# AI Task Processing Platform

A full-stack MERN + Python worker platform for processing text tasks asynchronously,
deployed on Kubernetes with GitOps (Argo CD) and CI/CD.

---

## Project Structure

```
ai-task-platform/
├── backend/              # Node.js + Express API
│   ├── src/
│   │   ├── config/       # DB + Redis connections
│   │   ├── controllers/  # Business logic
│   │   ├── middleware/   # Auth, error handling
│   │   ├── models/       # Mongoose schemas
│   │   ├── routes/       # Express routes
│   │   └── utils/        # Logger
│   ├── Dockerfile
│   └── package.json
├── frontend/             # React app
│   ├── src/
│   │   ├── components/   # Reusable UI components
│   │   ├── context/      # Auth context
│   │   ├── pages/        # Route pages
│   │   └── utils/        # Axios instance
│   ├── Dockerfile
│   └── nginx.conf
├── worker/               # Python background processor
│   ├── worker.py
│   ├── requirements.txt
│   └── Dockerfile
├── k8s/
│   ├── base/             # Shared K8s manifests
│   └── overlays/         # Staging / production patches
├── infra/
│   └── argocd-app.yaml   # Argo CD application
├── .github/workflows/
│   └── ci-cd.yml         # GitHub Actions pipeline
├── docker-compose.yml    # Local development
└── ARCHITECTURE.md
```

---

## Prerequisites (install these first)

| Tool        | Install command / link                              |
|-------------|-----------------------------------------------------|
| Node.js 20  | https://nodejs.org                                  |
| Python 3.12 | https://python.org                                  |
| Docker      | https://docs.docker.com/get-docker/                 |
| kubectl     | https://kubernetes.io/docs/tasks/tools/             |
| k3s         | `curl -sfL https://get.k3s.io | sh -`               |
| Argo CD CLI | https://argo-cd.readthedocs.io/en/stable/cli/       |

---

## Step 1 — Local Development with Docker Compose

### 1.1 Clone and configure environment

```bash
git clone https://github.com/YOUR_USERNAME/ai-task-platform.git
cd ai-task-platform

# Create backend .env from example
cp backend/.env.example backend/.env
# Edit backend/.env and set a real JWT_SECRET:
#   JWT_SECRET=my-super-secret-key-at-least-32-chars
```

### 1.2 Start all services

```bash
docker compose up --build
```

This starts: MongoDB, Redis, Backend API (port 5000), Worker (2 replicas), Frontend (port 3000).

### 1.3 Open the app

Visit http://localhost:3000 — register an account and create your first task!

### 1.4 Verify backend health

```bash
curl http://localhost:5000/health
# → {"status":"ok","timestamp":"...","service":"backend-api"}
```

---

## Step 2 — Kubernetes Deployment with k3s

### 2.1 Install k3s (single-node cluster)

```bash
curl -sfL https://get.k3s.io | sh -

# Make kubectl work without sudo:
mkdir -p ~/.kube
sudo cp /etc/rancher/k3s/k3s.yaml ~/.kube/config
sudo chown $USER ~/.kube/config
export KUBECONFIG=~/.kube/config

# Verify
kubectl get nodes
# NAME        STATUS   ROLES                  AGE   VERSION
# your-host   Ready    control-plane,master   1m    v1.28.x
```

### 2.2 Install nginx Ingress controller

```bash
kubectl apply -f https://raw.githubusercontent.com/kubernetes/ingress-nginx/controller-v1.8.2/deploy/static/provider/baremetal/deploy.yaml

# Wait for it to be ready
kubectl wait --namespace ingress-nginx \
  --for=condition=ready pod \
  --selector=app.kubernetes.io/component=controller \
  --timeout=120s
```

### 2.3 Push Docker images to Docker Hub

```bash
# Login to Docker Hub
docker login

DOCKERHUB_USERNAME=yourusername

# Build and push all images
docker build -t $DOCKERHUB_USERNAME/atp-backend:latest ./backend
docker push $DOCKERHUB_USERNAME/atp-backend:latest

docker build -t $DOCKERHUB_USERNAME/atp-worker:latest ./worker
docker push $DOCKERHUB_USERNAME/atp-worker:latest

docker build \
  --build-arg REACT_APP_API_URL=http://taskplatform.local/api \
  -t $DOCKERHUB_USERNAME/atp-frontend:latest ./frontend
docker push $DOCKERHUB_USERNAME/atp-frontend:latest
```

### 2.4 Update image names in K8s manifests

Edit these files and replace `YOUR_DOCKERHUB_USERNAME` with your actual username:
- `k8s/base/backend.yaml`
- `k8s/base/worker.yaml`
- `k8s/base/frontend.yaml`

### 2.5 Create the real JWT Secret

```bash
# DO NOT use the placeholder secrets.yaml for real deployments!
kubectl create namespace ai-task-platform

kubectl create secret generic app-secrets \
  --namespace=ai-task-platform \
  --from-literal=JWT_SECRET='your-very-long-random-secret-here' \
  --from-literal=REDIS_PASSWORD=''
```

### 2.6 Deploy to Kubernetes

```bash
# Apply all manifests (excluding secrets.yaml since we created it manually)
kubectl apply -f k8s/base/namespace.yaml
kubectl apply -f k8s/base/configmap.yaml
kubectl apply -f k8s/base/mongo.yaml
kubectl apply -f k8s/base/redis.yaml
kubectl apply -f k8s/base/backend.yaml
kubectl apply -f k8s/base/worker.yaml
kubectl apply -f k8s/base/frontend.yaml
kubectl apply -f k8s/base/ingress.yaml

# Or use Kustomize (recommended):
kubectl apply -k k8s/base/
```

### 2.7 Check everything is running

```bash
kubectl get all -n ai-task-platform

# You should see:
# pod/backend-xxx       Running
# pod/frontend-xxx      Running
# pod/worker-xxx        Running  (2 replicas)
# pod/mongo-xxx         Running
# pod/redis-xxx         Running
```

### 2.8 Access the app

```bash
# Add to /etc/hosts:
echo "127.0.0.1  taskplatform.local" | sudo tee -a /etc/hosts

# Visit http://taskplatform.local in your browser
```

---

## Step 3 — GitOps with Argo CD

### 3.1 Install Argo CD

```bash
kubectl create namespace argocd
kubectl apply -n argocd -f https://raw.githubusercontent.com/argoproj/argo-cd/stable/manifests/install.yaml

# Wait for pods
kubectl wait --for=condition=ready pod -l app.kubernetes.io/name=argocd-server -n argocd --timeout=120s
```

### 3.2 Access Argo CD UI

```bash
# Port-forward Argo CD server
kubectl port-forward svc/argocd-server -n argocd 8080:443

# Get initial admin password
kubectl -n argocd get secret argocd-initial-admin-secret \
  -o jsonpath="{.data.password}" | base64 -d && echo

# Login at https://localhost:8080
# Username: admin
# Password: (from above command)
```

### 3.3 Create a separate infra repository

1. Create a new GitHub repo called `ai-task-platform-infra`
2. Copy the `k8s/` folder into it
3. Push to GitHub

### 3.4 Connect Argo CD to your infra repo

Edit `infra/argocd-app.yaml` — replace `YOUR_USERNAME` with your GitHub username.

```bash
# Apply the Argo CD Application
kubectl apply -f infra/argocd-app.yaml

# Check sync status
kubectl get application -n argocd
```

Argo CD will now automatically sync any changes you push to your infra repo!

### 3.5 Take a screenshot of Argo CD dashboard

Visit https://localhost:8080 — you'll see your application with all its resources.
Take a screenshot for submission.

---

## Step 4 — CI/CD Setup (GitHub Actions)

### 4.1 Add GitHub Secrets to your app repository

Go to your GitHub repo → Settings → Secrets and variables → Actions → New secret:

| Secret Name          | Value                                    |
|----------------------|------------------------------------------|
| `DOCKERHUB_USERNAME` | Your Docker Hub username                 |
| `DOCKERHUB_TOKEN`    | Docker Hub access token (not password)   |
| `INFRA_REPO_TOKEN`   | GitHub PAT with repo write access        |
| `REACT_APP_API_URL`  | http://taskplatform.local/api            |

### 4.2 Create Docker Hub access token

1. Go to https://hub.docker.com/settings/security
2. Click "New Access Token"
3. Copy and save as `DOCKERHUB_TOKEN` secret

### 4.3 Create GitHub Personal Access Token (PAT)

1. Go to https://github.com/settings/tokens
2. Generate new token (classic)
3. Select `repo` scope
4. Save as `INFRA_REPO_TOKEN` secret

### 4.4 Trigger the pipeline

```bash
git add .
git commit -m "feat: initial commit"
git push origin main
```

Go to your GitHub repo → Actions tab to watch the pipeline run!

---

## API Reference

| Method | Endpoint           | Auth | Description           |
|--------|--------------------|------|-----------------------|
| POST   | /api/auth/register | No   | Create account        |
| POST   | /api/auth/login    | No   | Login → get JWT token |
| GET    | /api/auth/me       | Yes  | Get current user      |
| GET    | /api/tasks         | Yes  | List tasks (paginated)|
| POST   | /api/tasks         | Yes  | Create + queue task   |
| GET    | /api/tasks/:id     | Yes  | Get task + logs       |
| DELETE | /api/tasks/:id     | Yes  | Delete task           |
| GET    | /api/tasks/stats   | Yes  | Task count by status  |

### Supported operations
- `uppercase` — Convert text to UPPERCASE
- `lowercase` — Convert text to lowercase
- `reverse` — Reverse the string
- `word_count` — Count words, characters, sentences

---

## Useful kubectl commands

```bash
# Watch pods in real-time
kubectl get pods -n ai-task-platform -w

# View backend logs
kubectl logs -n ai-task-platform -l app=backend -f

# View worker logs
kubectl logs -n ai-task-platform -l app=worker -f

# Scale workers manually
kubectl scale deployment worker --replicas=5 -n ai-task-platform

# Restart a deployment
kubectl rollout restart deployment/backend -n ai-task-platform

# Exec into a pod
kubectl exec -it deploy/backend -n ai-task-platform -- sh
```
