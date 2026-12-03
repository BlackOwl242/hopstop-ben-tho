# Hopstop: Bến Thỏ

**Live Play (Vercel):** https://hopstop-ben-tho.vercel.app

A cozy 2.5D/3D mobile puzzle game built with **React 19**, **Three.js**, **TypeScript**, and **Tailwind CSS**. Clear the bunny parking plaza, match pastel vehicles to 9 sculpted rabbit breeds, and guide every flock safely on board across endless solvable levels.

## Highlights
- **100% Solvable Endless Generator (Lv 1 → Lv 5000+)**: Multi-angle 360° OBB parking formations with 3-species cohesive opening flocks and strict boosterless solvability verification.
- **Linked 90° Rotating Cars (`↻`)**: Tapping a rotator car spins all linked rotators simultaneously by `+90°` with collision-free footprints.
- **Priority Emergency Vehicles (`🚨`)**: Flashing red/blue roof siren lightbars with countdown turns; rescuing on time triggers express boarding, bunny surge, and bonus coins.
- **High-Contrast Focus Mode**: One-tap monochrome scenery toggle that mutes surrounding props and FX so only colorful cars and bunnies stand out.
- **Docked Bay Seat Badges**: Live projected seat counters (`loaded/capacity` with matching breed dots) underneath every parked bay vehicle.
- **Cozy 3D Performance**: GPU-instanced vehicles & Blender-sculpted 9-breed rabbits, 5 dynamic weather seasons, Graphics (`ĐẸP NHẤT` / `SIÊU MƯỢT`) toggle, and zero-GC hot loop.

## Local Development

```bash
npm install
npm run dev
```

## Build & Test

```bash
npm run build
npm run test
```
