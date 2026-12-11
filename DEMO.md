# Demo video script

Aim for about three minutes. Run the app locally before recording. Use OpenAI mode if you have completed the live-provider smoke test. Otherwise say that the recording uses the offline extractive mode and show how to enable OpenAI in the README. Keep the actual key and environment file off screen.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:25 | Create a demo account and open the workspace. | “This is ViralLens. I can upload a document, ask a question, and inspect the source behind the answer.” |
| 0:25–0:55 | Upload `demo/renewal-v1.txt`. Ask “What is the North America renewal period?” Open the citation and show the 30-day passage. | “The answer comes from an indexed passage. The source panel displays the filename, page, version, and original text.” |
| 0:55–1:25 | Use Replace with `demo/renewal-v2.txt`. Show version 2 and repeat the question. Confirm 60 days in the answer and source. | “Replacement updates the document and its index in one transaction. The next question retrieves the 60-day value from version two.” |
| 1:25–1:55 | In a separate browser profile, create a second account and ask the same question. | “This account has its own library. The application has no evidence available from this account, so it abstains.” |
| 1:55–2:20 | Return to the first account, delete the renewal policy, and repeat the question. | “Deleting the document also deletes its indexed passages. The question now returns insufficient evidence.” |
| 2:20–3:00 | Show README architecture and verification sections, then your passing test output. | “Next.js serves the workspace and Express handles authentication, indexing, and retrieval. PostgreSQL and pgvector rank evidence within each account. The automated browser tests exercise the main lifecycle and account isolation.” |

Use synthetic files in the recording. If you want to demonstrate PDF page citations, show the browser test `register, upload a two-page PDF, inspect evidence, replace, delete, and sign back in` with Playwright's headed mode after running the build.
