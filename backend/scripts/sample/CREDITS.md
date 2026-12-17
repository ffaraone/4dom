# Sample media credits

Everything here is for development and demos only (`make sample`, `make sample-media`).

- `avatars/*.png`: profile photos of the made-up sample users, made by
  `scripts/make_sample_media.py` with [DiceBear](https://www.dicebear.com/) (MIT) and its
  **Personas** style by [Draftbit](https://personas.draftbit.com/), licensed
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Options were chosen per user
  (hair, colours, glasses).
- `commented.json`: four hands played by a simple robot, with comments written for them.
  Every name in them is made up.
- `videos/` (not committed, made by `make sample-media`): the commented videos. The picture
  is the app's own video compositor, with the commentator's Personas avatar animated over it;
  the voice is [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache-2.0) through
  [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) (MIT); the cover photos are the
  app's (`frontend/src/assets/covers/CREDITS.md`).
- `clip.mp4`: a tiny placeholder, used for the other sample videos.
