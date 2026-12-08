# Star Basket （星星篮子）

A casual one-minute mini-game built for WeChat Mini Games. Slide the basket to catch falling stars, build combos, dodge bombs, and grab magnet and shield power-ups. The game speeds up every 15 seconds, up to level 8.

## Gameplay

- **Catch stars** to score; consecutive catches raise the combo multiplier up to x8.
- **Bombs** cost 30 points and reset the combo; missing a star also resets it.
- **Magnet** attracts nearby stars for 8 seconds. **Shield** blocks one bomb.
- Each round lasts 60 seconds. The best score is saved locally.
- Optional rewarded-video hooks (revive for +20 seconds, double score) are wired in code but stay inactive until an ad unit ID is configured.

## Tech

- Single-file Canvas game (`game.js`, ~450 lines), no third-party dependencies.
- Portrait layout, device-pixel-ratio aware rendering, particle effects, pause/resume, start and game-over panels — all drawn in code, no image assets.
- Built with the WeChat Mini Game runtime APIs (`wx.createCanvas`, touch events, local storage).

## Status

Registered as a WeChat Mini Game and currently in regulatory filing review. The code in this repo is the production build prepared for platform review.

## Run it

1. Open WeChat DevTools and import this folder as a Mini Game project.
2. Replace `touristappid` in `project.config.json` with your own AppID if you want to preview on a real device.
3. Compile and play.

## Screenshots

![Start screen](screenshots/shot-start.png)
![Gameplay](screenshots/shot-play.png)
