const Joi = require('joi');
const Task = require('../models/Task');
const { getQueue } = require('../config/redis');
const logger = require('../utils/logger');

const createTaskSchema = Joi.object({
  title: Joi.string().max(100).required(),
  inputText: Joi.string().max(10000).required(),
  operation: Joi.string().valid('uppercase', 'lowercase', 'reverse', 'word_count').required(),
});

// GET /api/tasks — list user's tasks
const getTasks = async (req, res, next) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(50, parseInt(req.query.limit) || 10);
    const skip = (page - 1) * limit;
    const { status } = req.query;

    const filter = { userId: req.user._id };
    if (status) filter.status = status;

    const [tasks, total] = await Promise.all([
      Task.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      Task.countDocuments(filter),
    ]);

    res.json({
      tasks,
      pagination: { page, limit, total, pages: Math.ceil(total / limit) },
    });
  } catch (err) {
    next(err);
  }
};

// GET /api/tasks/:id
const getTask = async (req, res, next) => {
  try {
    const task = await Task.findOne({ _id: req.params.id, userId: req.user._id });
    if (!task) return res.status(404).json({ error: 'Task not found' });
    res.json({ task });
  } catch (err) {
    next(err);
  }
};

// POST /api/tasks
const createTask = async (req, res, next) => {
  try {
    const { error, value } = createTaskSchema.validate(req.body);
    if (error) return res.status(400).json({ error: error.details[0].message });

    const task = await Task.create({
      ...value,
      userId: req.user._id,
      status: 'pending',
      logs: [{ level: 'info', message: 'Task created and queued for processing' }],
    });

    // Push to Redis queue
    const queue = getQueue();
    const job = await queue.add(
      { taskId: task._id.toString(), operation: task.operation, inputText: task.inputText },
      { jobId: task._id.toString() }
    );

    // Store the bull job ID
    task.jobId = job.id.toString();
    await task.save();

    logger.info(`Task created: ${task._id} | operation: ${task.operation}`);
    res.status(201).json({ message: 'Task created and queued', task });
  } catch (err) {
    next(err);
  }
};

// DELETE /api/tasks/:id
const deleteTask = async (req, res, next) => {
  try {
    const task = await Task.findOne({ _id: req.params.id, userId: req.user._id });
    if (!task) return res.status(404).json({ error: 'Task not found' });

    if (task.status === 'running') {
      return res.status(400).json({ error: 'Cannot delete a running task' });
    }

    await task.deleteOne();
    res.json({ message: 'Task deleted successfully' });
  } catch (err) {
    next(err);
  }
};

// GET /api/tasks/stats
const getStats = async (req, res, next) => {
  try {
    const stats = await Task.aggregate([
      { $match: { userId: req.user._id } },
      { $group: { _id: '$status', count: { $sum: 1 } } },
    ]);

    const result = { pending: 0, running: 0, success: 0, failed: 0, total: 0 };
    stats.forEach(s => {
      result[s._id] = s.count;
      result.total += s.count;
    });

    res.json({ stats: result });
  } catch (err) {
    next(err);
  }
};

module.exports = { getTasks, getTask, createTask, deleteTask, getStats };
