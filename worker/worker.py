"""
AI Task Processing Worker
Reads jobs from Redis queue (Bull-compatible) and processes them.
"""
import os
import json
import time
import signal
import logging
from datetime import datetime, timezone

import redis
from pymongo import MongoClient
from pymongo.errors import PyMongoError
from dotenv import load_dotenv

load_dotenv()

# ── Logging ───────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=getattr(logging, os.getenv("LOG_LEVEL", "INFO")),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("worker")


# ── Operations ────────────────────────────────────────────────────────────────
def process_operation(operation: str, input_text: str) -> dict:
    """Run the requested operation and return result + logs."""
    logs = []

    def log(msg, level="info"):
        logs.append({"timestamp": datetime.now(timezone.utc).isoformat(), "level": level, "message": msg})
        logger.info(msg)

    log(f"Starting operation: {operation}")

    if operation == "uppercase":
        result = input_text.upper()
        log(f"Converted {len(input_text)} characters to uppercase")

    elif operation == "lowercase":
        result = input_text.lower()
        log(f"Converted {len(input_text)} characters to lowercase")

    elif operation == "reverse":
        result = input_text[::-1]
        log(f"Reversed string of {len(input_text)} characters")

    elif operation == "word_count":
        words = input_text.split()
        unique_words = set(w.lower() for w in words)
        result = {
            "total_words": len(words),
            "unique_words": len(unique_words),
            "characters": len(input_text),
            "characters_no_spaces": len(input_text.replace(" ", "")),
            "sentences": input_text.count(".") + input_text.count("!") + input_text.count("?"),
            "paragraphs": len([p for p in input_text.split("\n\n") if p.strip()]),
        }
        log(f"Word count complete: {result['total_words']} words, {result['unique_words']} unique")

    else:
        raise ValueError(f"Unknown operation: {operation}")

    log(f"Operation '{operation}' completed successfully")
    return {"result": result, "logs": logs}


# ── Worker ────────────────────────────────────────────────────────────────────
class TaskWorker:
    QUEUE_KEY = "bull:task-processing:wait"
    ACTIVE_KEY = "bull:task-processing:active"

    def __init__(self):
        self.running = True
        self._setup_connections()
        self._setup_signals()

    def _setup_connections(self):
        redis_host = os.getenv("REDIS_HOST", "localhost")
        redis_port = int(os.getenv("REDIS_PORT", 6379))
        redis_password = os.getenv("REDIS_PASSWORD") or None

        mongo_uri = os.getenv("MONGODB_URI", "mongodb://localhost:27017/ai-task-platform")

        logger.info(f"Connecting to Redis at {redis_host}:{redis_port}")
        self.redis = redis.Redis(
            host=redis_host,
            port=redis_port,
            password=redis_password,
            decode_responses=True,
            socket_connect_timeout=10,
            retry_on_timeout=True,
        )
        self.redis.ping()
        logger.info("Redis connected")

        logger.info(f"Connecting to MongoDB")
        self.mongo = MongoClient(mongo_uri, serverSelectionTimeoutMS=5000)
        self.db = self.mongo.get_default_database()
        self.tasks_col = self.db["tasks"]
        logger.info("MongoDB connected")

    def _setup_signals(self):
        signal.signal(signal.SIGTERM, self._handle_shutdown)
        signal.signal(signal.SIGINT, self._handle_shutdown)

    def _handle_shutdown(self, signum, frame):
        logger.info("Shutdown signal received. Finishing current job...")
        self.running = False

    def _get_next_job(self):
        """
        Bull stores jobs as JSON in Redis lists.
        BRPOPLPUSH moves job from wait → active atomically.
        """
        try:
            raw = self.redis.brpoplpush(self.QUEUE_KEY, self.ACTIVE_KEY, timeout=5)
            if not raw:
                return None
            return raw
        except redis.RedisError as e:
            logger.error(f"Redis error while fetching job: {e}")
            time.sleep(2)
            return None

    def _complete_job(self, raw_job: str):
        """Remove from active list after processing."""
        try:
            self.redis.lrem(self.ACTIVE_KEY, 1, raw_job)
        except redis.RedisError as e:
            logger.warning(f"Failed to remove job from active queue: {e}")

    def _update_task(self, task_id: str, update: dict):
        from bson import ObjectId
        try:
            self.tasks_col.update_one(
                {"_id": ObjectId(task_id)},
                {"$set": update}
            )
        except PyMongoError as e:
            logger.error(f"MongoDB update failed for task {task_id}: {e}")

    def _push_log(self, task_id: str, message: str, level: str = "info"):
        from bson import ObjectId
        entry = {"timestamp": datetime.now(timezone.utc), "level": level, "message": message}
        try:
            self.tasks_col.update_one(
                {"_id": ObjectId(task_id)},
                {"$push": {"logs": entry}}
            )
        except PyMongoError as e:
            logger.warning(f"Failed to push log for task {task_id}: {e}")

    def process_job(self, raw_job: str):
        """Parse Bull job format and dispatch to operation handler."""
        try:
            job_data = json.loads(raw_job)
            # Bull wraps job data in {"data": {...}, "id": ..., ...}
            data = job_data.get("data", job_data)
            task_id = data.get("taskId")
            operation = data.get("operation")
            input_text = data.get("inputText", "")

            if not task_id:
                logger.error("Job missing taskId, skipping")
                return

            logger.info(f"Processing task {task_id} | operation: {operation}")

            # Mark as running
            self._update_task(task_id, {
                "status": "running",
                "startedAt": datetime.now(timezone.utc),
            })
            self._push_log(task_id, f"Worker picked up task. Operation: {operation}")

            # Simulate slight processing delay for realism
            time.sleep(0.5)

            # Run operation
            output = process_operation(operation, input_text)

            # Mark success
            now = datetime.now(timezone.utc)
            self._update_task(task_id, {
                "status": "success",
                "result": output["result"],
                "completedAt": now,
            })
            for log_entry in output["logs"]:
                self._push_log(task_id, log_entry["message"], log_entry["level"])

            self._push_log(task_id, "Task completed successfully")
            logger.info(f"Task {task_id} completed successfully")

        except Exception as e:
            logger.error(f"Task processing failed: {e}", exc_info=True)
            try:
                task_id = json.loads(raw_job).get("data", {}).get("taskId")
                if task_id:
                    self._update_task(task_id, {
                        "status": "failed",
                        "errorMessage": str(e),
                        "completedAt": datetime.now(timezone.utc),
                    })
                    self._push_log(task_id, f"Task failed: {e}", level="error")
            except Exception as inner_e:
                logger.error(f"Failed to update task to failed state: {inner_e}")

    def run(self):
        logger.info("Worker started. Waiting for jobs...")
        while self.running:
            raw_job = self._get_next_job()
            if raw_job:
                self.process_job(raw_job)
                self._complete_job(raw_job)
        logger.info("Worker stopped gracefully")


if __name__ == "__main__":
    worker = TaskWorker()
    worker.run()
