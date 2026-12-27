# Code-Server for desloop

A full VS Code with a terminal in the browser. Learners open it from a practical step (the tool is called **Code-Server**). It is used in the full-stack course (1.4) and is open to teens and adults.

## Safety first
A learner can run any command in the terminal. So:
- Run **one instance per class or school**, and let the teacher hold the password. Do not share one public instance with everyone.
- Put **no desloop secrets** (database URLs, JWT, keys) in this service. It does not need any.
- Use a small, separate service so a runaway program cannot slow the platform down.
- Learners must save their work to GitHub; the workspace disk is not a backup.

## Deploy on Render
1. New, Web Service, from this repo, **Runtime: Docker**, root directory `services/code-server`. Pick a paid plan with at least 1 GB of memory; the free plan is too small.
2. Add the environment variable `PASSWORD` (a long one). Keep it out of Git and chat.
3. Add a persistent disk mounted at `/home/coder/workspace` if you want files to survive restarts.
4. Copy the service address (for example `https://desloop-code.onrender.com`) into the **`CODE_SERVER_URL`** variable on `desloop-api`.

Until `CODE_SERVER_URL` is set the tool opens the plain browser editor at vscode.dev (no terminal).

## Run it on your own computer
```
docker build -t desloop-code services/code-server
docker run -p 8080:8080 -e PASSWORD=choose-one -v "$PWD/workspace:/home/coder/workspace" desloop-code
```
Then open http://localhost:8080.
