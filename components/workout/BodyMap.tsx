import type { MuscleGroup } from "@/constants/exercises";
import { Colors } from "@/constants/theme";
import Svg, { Ellipse, G, Path } from "react-native-svg";

type MusclePath = { muscle: MuscleGroup; d: string };

/** The part of the drawing the figure fills, so there is no empty space around it. */
const VIEW_BOX = { x: 20, y: 8, width: 160, height: 390 };

const BODY_COLOR = "#22262C";
const RESTING_COLOR = "#343942";
/** The accent color, dimmed. */
const SUPPORTING_COLOR = "#6F6038";

// Each path draws the right half of the body. The left half is the same drawing, mirrored.
const BODY_OUTLINE =
  "M100 40 L109 42 C109 54 113 60 125 64 C141 67 151 76 152 94 C156 108 158 120 158 132 C163 148 166 164 168 180 C173 187 174 198 171 208 C168 215 162 213 160 205 L156 184 C149 168 144 153 141 136 C139 126 138 118 136 112 C136 128 132 142 129 156 C129 168 135 180 136 198 C139 222 136 248 130 268 C134 286 133 306 127 332 C124 350 122 364 122 376 C127 384 133 390 131 396 L111 396 C107 388 108 376 109 366 C105 344 104 322 107 300 C108 288 107 278 106 268 C103 246 102 228 100 212 Z";

const FRONT_MUSCLES: MusclePath[] = [
  { muscle: "back", d: "M109 52 C111 60 117 64 123 67 L106 71 L104 60Z" },
  { muscle: "chest", d: "M101.5 77 C111 71 124 72 133 81 C137 92 133 104 121 108 C113 110 105 108 101.5 104Z" },
  { muscle: "shoulders", d: "M125 67 C140 67 150 77 151 95 C150 101 147 104 143 105 C141 92 136 80 125 72Z" },
  { muscle: "biceps", d: "M138 105 C142 109 147 108 151 104 C155 115 156 124 156 132 C152 137 146 138 143 134 C140 124 138 115 138 105Z" },
  { muscle: "forearms", d: "M143 139 C147 142 153 141 157 137 C161 151 164 165 165 179 L158 182 C151 168 146 154 143 139Z" },
  { muscle: "core", d: "M101.5 111 L114 113 C115 117 115 121 114 124 L101.5 124Z" },
  { muscle: "core", d: "M101.5 127 L114 127 C115 131 115 135 114 139 L101.5 139Z" },
  { muscle: "core", d: "M101.5 142 L114 142 C115 146 115 150 114 154 L101.5 154Z" },
  { muscle: "core", d: "M101.5 157 L114 157 C114 176 109 192 101.5 202Z" },
  { muscle: "core", d: "M118 112 C125 111 130 108 133 105 C133 124 130 142 126 156 C124 162 121 167 118 171Z" },
  { muscle: "quads", d: "M119 184 C126 176 132 182 133 198 C136 222 133 246 128 263 C122 261 119 249 117 236 C114 216 114 198 119 184Z" },
  { muscle: "quads", d: "M104 214 C108 204 112 206 113 224 C115 242 118 253 120 263 C115 270 109 268 108 261 C104 244 103 228 104 214Z" },
  { muscle: "calves", d: "M121 282 C130 288 131 306 125 328 C122 340 120 350 118 358 C115 338 115 304 121 282Z" },
  { muscle: "calves", d: "M110 288 C114 294 114 320 114 346 C109 328 107 306 110 288Z" },
];

const BACK_MUSCLES: MusclePath[] = [
  { muscle: "back", d: "M101.5 46 L108 48 C110 60 117 65 125 68 C120 80 112 96 101.5 122Z" },
  { muscle: "back", d: "M128 71 C135 78 137 84 137 89 C129 88 122 91 114 97 C118 88 122 79 128 71Z" },
  { muscle: "back", d: "M104 122 C111 104 120 93 135 92 C137 110 132 132 123 147 C114 143 107 136 104 122Z" },
  { muscle: "back", d: "M101.5 129 C104 140 111 148 120 152 C119 160 112 166 101.5 170Z" },
  { muscle: "shoulders", d: "M125 67 C140 67 150 77 151 95 C150 101 147 104 143 105 C141 92 136 80 125 72Z" },
  { muscle: "triceps", d: "M138 105 C142 109 147 108 151 104 C155 115 156 124 156 132 C152 137 146 138 143 134 C140 124 138 115 138 105Z" },
  { muscle: "forearms", d: "M143 139 C147 142 153 141 157 137 C161 151 164 165 165 179 L158 182 C151 168 146 154 143 139Z" },
  { muscle: "glutes", d: "M101.5 176 C111 166 125 168 131 179 C136 192 133 205 124 210 C114 214 105 212 101.5 206Z" },
  { muscle: "hamstrings", d: "M118 216 C126 214 132 211 135 206 C137 228 133 250 127 267 C121 264 118 244 118 216Z" },
  { muscle: "hamstrings", d: "M103.5 215 L115 217 C115 236 118 252 119 265 C114 270 109 268 107.5 261 C104 246 103 230 103.5 215Z" },
  { muscle: "calves", d: "M119.5 279 C130 284 133 304 126 325 C122 328 118.5 323 118 316Z" },
  { muscle: "calves", d: "M108 283 C113 277 117 282 117 296 L115.5 321 C111 327 107 318 106.5 308Z" },
];

type Props = {
  view: "front" | "back";
  main: MuscleGroup[];
  supporting: MuscleGroup[];
  height: number;
};

/** A body from the front or back, with the trained muscles highlighted. */
export default function BodyMap({ view, main, supporting, height }: Props) {
  const getColor = (muscle: MuscleGroup) => {
    if (main.includes(muscle)) return Colors.accent.primary;
    return supporting.includes(muscle) ? SUPPORTING_COLOR : RESTING_COLOR;
  };

  const half = (
    <>
      <Path d={BODY_OUTLINE} fill={BODY_COLOR} />
      {(view === "front" ? FRONT_MUSCLES : BACK_MUSCLES).map(({ muscle, d }) => (
        <Path key={d} d={d} fill={getColor(muscle)} />
      ))}
    </>
  );

  return (
    <Svg
      width={(height * VIEW_BOX.width) / VIEW_BOX.height}
      height={height}
      viewBox={`${VIEW_BOX.x} ${VIEW_BOX.y} ${VIEW_BOX.width} ${VIEW_BOX.height}`}
    >
      <Ellipse cx={100} cy={28} rx={14.5} ry={18} fill={BODY_COLOR} />
      <G>{half}</G>
      <G transform="translate(200 0) scale(-1 1)">{half}</G>
    </Svg>
  );
}
