# GitHub submission

1. Run `npm ci`, `npm run check`, and `npm test`. For generated answers, run the live-provider smoke check in the README.
2. Create an empty GitHub repository with visibility appropriate for the assignment. For a private repository, invite the reviewers and verify their access.
3. In the project directory, create the initial commit if the folder is still untracked. Replace `YOUR_HANDLE` and `YOUR_REPO` before pushing.

   ```sh
   git init -b main
   git add .
   git status --short
   git diff --cached --stat
   git commit -m "Build ViralLens document chat with grounded citations"
   git remote add origin https://github.com/YOUR_HANDLE/YOUR_REPO.git
   git push -u origin main
   ```

   Before committing, confirm that the staged list contains source code, the lockfile, sample policies, tests and documentation. Verify that `.env`, database files, browser reports, and credentials are absent. If the repository already exists locally, use its current branch and configured remote.

4. Check the GitHub README and confirm that the launch command, AI setup, and test instructions render correctly. Review the recording with the link open in a signed-out session or with your intended sharing settings.
5. Submit the repository URL, demo video URL, and the run command or deployed URL via the submission channel specified by ViralLens.

## Submission text

Hi ViralLens team,

Here is my submission for the document-chat assignment.

- Repository — [GitHub URL]
- Demo — [video URL]
- Run locally — `docker compose up --build`, then open `http://127.0.0.1:3000`

The README covers the architecture, local and OpenAI modes, and the verification commands. The demo walks through an answer with a citation, document version replacement, account isolation, and deletion.

Best,

Khushal
