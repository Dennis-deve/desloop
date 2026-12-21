# Kubernetes manifests

For a managed cluster (AKS, EKS, GKE, DigitalOcean). Not run in the build sandbox (no cluster), so apply to a staging cluster first.

```bash
kubectl apply -f namespace.yaml
kubectl -n desloop create secret generic desloop-secrets \
  --from-literal=DATABASE_URL='postgres://USER:PASS@HOST:5432/desloop?sslmode=require' \
  --from-literal=JWT_SECRET='at-least-32-random-characters' \
  --from-literal=AI_SERVICE_KEY='another-long-random-value' \
  --from-literal=PAYSTACK_SECRET_KEY='sk_test_...'
# Edit the image names and the two domains in api.yaml, web.yaml and ingress.yaml, then:
kubectl apply -f api.yaml -f web.yaml -f ai.yaml -f ingress.yaml
```

Use a **managed Postgres** (automatic backups, failover, point-in-time recovery) instead of running the database in the cluster.
What each file does for availability:

| Piece | Why |
|---|---|
| `replicas: 3` and a topology spread | Copies land on different machines, so one machine failing loses a third, not everything. |
| `readinessProbe` on `/health/ready` | A copy only gets traffic when it can reach the database, and stops getting it the moment it starts draining. |
| `preStop` sleep and `terminationGracePeriodSeconds` | On deploy or scale-down the copy is removed from the load balancer first, then drains, so no request is cut off. |
| `PodDisruptionBudget` | Node upgrades can never take the API below 2 copies. |
| `HorizontalPodAutoscaler` | More copies when CPU rises, before shedding is needed. Shedding is the last line of defence. |
| `maxUnavailable: 0` rolling update | A deploy always adds a healthy copy before removing an old one. |
