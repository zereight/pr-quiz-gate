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

To keep code on your machine, use a local model in Ollama. It must allow browser extensions and have room for the whole diff:

```sh
OLLAMA_ORIGINS='chrome-extension://*' OLLAMA_CONTEXT_LENGTH=16384 ollama serve
```

## Languages

The interface follows Chrome's language: English, 한국어, 日本語, 简体中文, 繁體中文, Español, Português (Brasil), Français and Deutsch. Other languages fall back to English.
Quiz questions start in Chrome's language too. You can type any other language in settings.

To add a language, copy `_locales/en/messages.json` to `_locales/<code>/` and translate it. `npm test` checks that nothing is missing.

## How it works

- Clicking Approve or Merge opens the quiz first, in Chrome's side panel, so you can read the code while you answer. Comments, change requests and revoking an approval are not blocked.
- One wrong answer means reading the explanations and trying new questions.
- If you move to another page or the button changes while you answer, press Approve or Merge once more after passing.
- Until you submit, closing the quiz or restarting Chrome keeps the same questions and your chosen answers. You can also ask for new questions.
- Questions you got wrong stay under **Past mistakes**, opened from the quiz or settings (last 100 failed attempts).
- A pass is tied to the diff. New commits need a new quiz.
- Each question quotes a line of code, and is dropped if that line is not in the diff. The AI can still mark the wrong answer as correct.
- Lock files, source maps, snapshots, SVGs and binary files are not quizzed. The quiz lists them, and a PR with nothing else passes with a notice.
- If the AI or network fails, the buttons stay blocked. In an emergency, turn the extension off.

Add GitHub Enterprise or self-hosted GitLab addresses in settings.

## Where your code goes

The PR title, description and diff go to the AI server you chose. You are asked once per repository.
Common token formats and private keys are masked, but not every secret can be caught. See the [privacy policy](PRIVACY.md).

## Limits

A PR author can write text in the diff that tries to steer the AI toward easy questions. The prompt tells it to ignore such text, but that is not a guarantee.
On Bitbucket, buttons are recognized only when the site is in English or Korean.
Only browsers with this extension are blocked. Other browsers, mobile apps, the command line and the API can still approve and merge.
To enforce this for a team, you need a required check on the server.

## Develop

```sh
npm ci
npm test                      # core logic tests
node test/preview-server.js   # fake PR pages, no sign-in needed
```

If a site changes its buttons, edit `RULES` in `src/detect.js`.
