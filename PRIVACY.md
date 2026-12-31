# Privacy policy

Effective 2026-12-31. This policy covers the PR Quiz Gate Chrome extension.

The developer runs no server for this extension and receives no data from it. There are no analytics, ads or tracking.

## What the extension uses

| Data | Why | Where it goes |
|---|---|---|
| Title, description and diff of the pull request you approve or merge | To write the quiz | The AI server you chose in settings, after you agree once per repository |
| API key | To sign in to that AI server | That AI server only |
| Settings, agreed repositories, added site addresses, and a hash of each diff you passed | To remember your choices and passes | Stays in your browser |
| Unfinished quiz, including quoted lines of code, and the answers you chose | To let you continue later and to grade answers | Stays in your browser until you submit it or it is replaced by a new quiz |
| Questions you got wrong, including quoted lines of code, from your last 100 failed attempts | To show your past mistakes | Stays in your browser until you delete it |
| Title and description of the pull request being quizzed | To hand them to the side panel | Stays in memory until the browser closes |
| Recent questions | To avoid repeats | Stays in memory until the browser closes. Also sent to the AI server when a new quiz is made |

The diff is downloaded from GitHub, GitLab or Bitbucket with your existing sign-in. The extension does not read or store your password or cookies.

Common token formats and private keys are masked before sending, but not every secret can be caught.
The API key is stored unencrypted in your browser profile.
The AI provider handles what it receives under its own policy. If you choose a relay such as OpenRouter or Magpie, it may pass the data to other AI providers.

## Your control

You can delete past mistakes on their page. Removing the extension deletes everything it stored. To stop sending data, turn the extension off.

## Limited Use

The use of information received from Google APIs will adhere to the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the Limited Use requirements.
Data is used only to create and grade the quiz. It is never sold, used for ads or credit decisions, or read by the developer.

## Contact

Open an issue at https://github.com/zereight/pr-quiz-gate/issues.
