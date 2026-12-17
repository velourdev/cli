<p align="center">
  <a href="https://velour.sh"><img src="https://cdn.jsdelivr.net/gh/velourdev/velour@595d041726bd/assets/banner.png" alt="Velour" width="100%"></a>
</p>

<h1 align="center">Velour CLI</h1>

<p align="center">
  Find, download and run uncensored open models on your own machine.<br>
  Pick from the Stash, see what fits your Mac, start talking.
</p>

<p align="center">
  <a href="https://velour.sh">velour.sh</a> · <a href="https://velour.sh/docs#cli">Docs</a> · <a href="https://x.com/useVelour">@useVelour</a>
</p>

> Early version, for Macs with Apple silicon.

## Try it

Needs Node 20 or newer.

```bash
npm install -g https://github.com/velourdev/cli/tarball/main
velour check
```

## Commands

| Command | What it does |
|---|---|
| `velour check` | Shows what this Mac can run |
| `velour list [words]` | Models in [the Stash](https://velour.sh/models?shelf=stash) that fit |
| `velour run <model>` | Downloads if needed, then opens a chat |
| `velour run <model> "text"` | Asks one thing and leaves |
| `velour pull <model>` | Downloads only |
| `velour serve <model>` | A local API in the chat completions format |
| `velour installed` | Models on this Mac |
| `velour rm <model>` | Deletes a model |

Part of a name is enough: `velour run qwen 9b`. You see the exact model, size and licence before anything downloads.

Some models can think before they answer. That is off by default, because small ones can go round in circles. Turn it on with `--think`.

## Local or hosted

Local chats stay on your machine. To use a hosted model from the same tool, make a key at [velour.sh/keys](https://velour.sh/keys):

```bash
export VELOUR_API_KEY=your_key
velour run thedrummer/cydonia-24b-v4.1 --cloud
```

Hosted messages go to Velour and use your credit.

## How it works

- The model list comes from velour.sh. Files come straight from each maker's page on Hugging Face. Velour does not host them.
- Every download is checked against its published SHA-256. A stopped download continues where it left off.
- Models run on [llama.cpp](https://github.com/ggml-org/llama.cpp), downloaded from its own release page at a fixed version and checksum.
- The local server listens on this machine only and needs a key.
- Everything is kept in `~/.velour`. Delete that folder to remove it all.

Each model belongs to its maker and has its own licence. Makers call these models uncensored; Velour has not tested the local versions yet.

## Licence

[MIT](LICENSE) for the code in this repo. Models keep their own licences.
