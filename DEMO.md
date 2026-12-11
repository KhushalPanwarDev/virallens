# Demo video script

Aim for about three minutes. Open [ViralLens locally](http://127.0.0.1:3000) and create a fresh demo account so your personal uploads and email stay off screen. This walkthrough uses the offline demo mode. Ask each question in full because each turn searches the documents independently.

| Time | Show | Say |
| --- | --- | --- |
| 0:00–0:25 | Create a demo account and open the workspace. | “This is ViralLens. I can upload a document, ask a question, and inspect the source behind the answer.” |
| 0:25–0:55 | Upload `demo/renewal-v1.txt`. Ask “What is the North America renewal period?” Open the citation and show the 30-day passage. | “I’m using the offline demo mode. It found 30 days in the uploaded policy. I can open the citation to see the original passage on page one.” |
| 0:55–1:25 | Use Replace with `demo/renewal-v2.txt`. Show version 2 and repeat the question. Confirm 60 days in the answer and source. | “Replacement updates the document and its index in one transaction. The next question retrieves the 60-day value from version two.” |
| 1:25–1:55 | In a private window or separate browser profile, create a second account and ask “What is the North America renewal period?” | “The second account has an empty library. It can’t retrieve the first account’s policy, so the app says it has insufficient evidence.” |
| 1:55–2:20 | Return to the first account, delete the renewal policy, and repeat the question. | “Deleting the document also deletes its indexed passages. The question now returns insufficient evidence.” |
| 2:20–3:00 | Show README architecture and verification sections, then your passing test output. | “Next.js serves the workspace and Express handles authentication, indexing, and retrieval. PostgreSQL and pgvector rank evidence within each account. The automated browser tests exercise the main lifecycle and account isolation.” |

For an optional check before replacement, ask “What is the North America cancellation period?” The sample policy covers renewal, so the updated local matcher abstains. Greetings, follow-ups such as “why,” and requests for the current context are outside this document lookup flow.
