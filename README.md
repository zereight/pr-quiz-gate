# PR Quiz Gate

[한국어](README.ko.md)

A Chrome extension that keeps Approve and Merge blocked until you pass a quiz about the PR.
Works on GitHub, GitLab and Bitbucket Cloud.

## Install

1. Open `chrome://extensions` and turn on **Developer mode**.
2. Click **Load unpacked** and choose this folder.
3. Settings open on install. Choose an AI provider, enter your API key and a model, then click **Save and test**.
4. Reload PR pages that were already open.

## Choose an AI

There is no default. Pick OpenAI, Anthropic, Google Gemini, OpenRouter, Ollama or [Magpie](https://usemagpie.ai), or enter any OpenAI-compatible server.
Usage is billed to the account behind your API key. The key is stored unencrypted in your browser profile.

To keep code on your machine, use a local model in Ollama. It must allow browser extensions:

```sh
OLLAMA_ORIGINS='chrome-extension://*' ollama serve
```

The interface follows Chrome's language (English or Korean). You can set the quiz language to any language in settings.

## How it works

- Clicking Approve or Merge opens the quiz first. Comments, change requests and revoking an approval are not blocked.
- One wrong answer means reading the explanations and trying new questions.
- A pass is tied to the diff. New commits need a new quiz.
- Each question quotes a line of code, and is dropped if that line is not in the diff. The AI can still mark the wrong answer as correct.
- PRs with only lock files, generated files, images or renames pass without a quiz.
- If the AI or network fails, the buttons stay blocked. In an emergency, turn the extension off.

Add GitHub Enterprise or self-hosted GitLab addresses in settings. Chrome clears this list when the extension updates, so add them again.

## Where your code goes

The PR title, description and diff go to the AI server you chose. You are asked once per repository.
Common token formats and private keys are masked, but not every secret can be caught.

## Limits

On Bitbucket, buttons are recognized only when the site is in English or Korean.
Only browsers with this extension are blocked. Other browsers, mobile apps, the command line and the API can still approve and merge.
To enforce this for a team, you need a required check on the server.

## Develop

```sh
npm test                      # core logic tests
node test/preview-server.js   # fake PR pages, no sign-in needed
```

If a site changes its buttons, edit `RULES` in `src/detect.js`.
