# Capture the Flag — 3v3 Paper-Craft Paintball (Godot 4 + Blender)

A sunlit tabletop **Paper-Craft** 3D top-down 3v3 Capture the Flag paintball game built with **Godot 4.8** and **Blender 4.0**, designed with mobile-first touch ergonomics and full desktop support.

## Highlights

- **Bespoke Blender 4.0 Paper-Craft 3D Assets (`blender/papercraft_assets.blend`)**:
  - Articulated origami paintball troopers (`fighter_papercraft.glb`) with 3 role headgear crests (**Striker** golden origami fin, **Scout** winged paper cap, **Defender** fortress shield crest), CO2 air-pack, paintball marker with filled paintball hopper, and stamping origami boots.
  - Multi-tier team fortress flag bases (`flag_base.glb`), swallowtail fluttering paper flags (`flag_entity.glb`), corrugated cardboard barricades with masking tape & standee gussets (`cover_cardboard_wall.glb`), stacked shipping crates (`cover_paper_crates.glb`), faceted origami boulders (`cover_origami_rock.glb`), spinning centerpiece paper pinwheel monument (`center_monument.glb`), pleated origami pine trees on cardstock X-stands (`prop_origami_tree.glb`), blossoming paper bushes, perimeter craft fences, and a brass-bradded corrugated diorama tray (`diorama_tray.glb`).
- **Custom Paper-Craft Shaders & Sunlit Studio Lighting**:
  - `shaders/paper_craft.gdshader`: World-aligned cotton cardstock fiber & corrugated cardboard normal maps, crisp white die-cut cardstock Fresnel edge sheen, fold shading, hit-flash, and localized glossy enemy paint speckles on damaged troopers.
  - `shaders/paint_splat.gdshader`: Glossy wet acrylic paint splatters (`roughness = 0.12`) contrasting against matte cotton cardstock (`roughness = 0.90`).
  - `shaders/flag_flutter.gdshader`: Breeze-animated swallowtail flag with sunlit paper translucency (`BACKLIGHT`).
- **Tactical 3v3 CTF Paintball Gameplay**:
  - 3 Coral (Player + 2 AI) vs 3 Cobalt (3 AI) with distinct **Striker**, **Scout**, and **Defender** brains powered by deterministic A* navigation (`ArenaGrid`), predictive paintball aiming, carrier interception, teammate escorting, and 3 difficulty levels (`CHILL`, `STANDARD`, `PRO`).
  - Classic CTF rules: grab enemy flag, bring it home while your own flag is safe to score (+1, first to 3 wins or Sudden Death Overtime), touch your dropped flag to return it, and burst into origami confetti when paint-tagged out!
- **Mobile-Friendly Design**:
  - Responsive landscape stretch scaling (`canvas_items` + `expand`) for phones and tablets, GL Compatibility renderer for smooth mobile GPU performance, multi-touch twin-stick paper-craft virtual joysticks (Move + Aim/Auto-Fire with subtle magnetic aim assist), tactile `DASH` cooldown button, offscreen flag pointers, and one-tap `TOUCH` / `KEYS` toggle.

## Controls

| Action | Mobile (Touch) | Desktop (Keyboard & Mouse) |
| :--- | :--- | :--- |
| **Move** | Left Virtual Thumbstick | `WASD` or Arrow Keys |
| **Aim & Shoot** | Drag Right Virtual Thumbstick | Aim with Mouse + Hold Left Click |
| **Paper-Fold Dash** | Tap `DASH` Button | `Space` or `Shift` |
| **Pause** | Top-Right `\|\|` Button | `Esc` |

## Running & Rebuilding Assets

1. **Open & Play in Godot 4**: Open `project.godot` in Godot 4.8+ and press **F5** (Play).
2. **Edit or Regenerate Blender 3D Models**:
   - Inspect/edit `blender/papercraft_assets.blend` in Blender 4.0+, or regenerate all 11 `.glb` models programmatically:
     ```bash
     blender --background --python blender/generate_all_assets.py
     ```
3. **Regenerate Procedural Paper Textures & Audio**:
   ```bash
   python3 tools/generate_textures.py
   python3 tools/generate_audio.py
   ```
4. **Run Automated CTF Gameplay Verification**:
   ```bash
   godot --headless --path . res://tools/VerifyScene.tscn
   ```
5. **Mobile Export**: Configured for landscape orientation (`sensor_landscape`), `gl_compatibility` renderer, and ETC2/ASTC texture compression — ready to add Android/iOS/Web export presets in Godot's **Project → Export** menu.
