import { Colors, Typography } from "@/constants/theme";
import { firstLetterToUpperCase } from "@/lib/utils/string";
import type { WorkoutMuscles } from "@/lib/utils/workoutMuscles";
import Svg, { Circle, Line, Polygon, Text as SvgText } from "react-native-svg";

const WIDTH = 296;
const HEIGHT = 226;
const CENTER_X = WIDTH / 2;
const CENTER_Y = 112;
const RADIUS = 84;
const LABEL_GAP = 13;
const RING_RADII = [RADIUS / 3, (RADIUS * 2) / 3, RADIUS];
const GRID_COLOR = "#343942";

/** Sets for each body area. The area with the most sets reaches the outer ring. */
export default function MuscleRadar({ areas }: { areas: WorkoutMuscles["areas"] }) {
  const mostSets = Math.max(...areas.map(({ setCount }) => setCount));

  /** A point on an area's line, starting at the top and going clockwise. */
  const getPoint = (index: number, distance: number) => {
    const angle = (2 * Math.PI * index) / areas.length;
    return { x: CENTER_X + distance * Math.sin(angle), y: CENTER_Y - distance * Math.cos(angle) };
  };
  const toPolygon = (points: { x: number; y: number }[]) => points.map(({ x, y }) => `${x},${y}`).join(" ");

  const setPoints = areas.map(({ setCount }, index) => getPoint(index, (RADIUS * setCount) / mostSets));

  return (
    <Svg width={WIDTH} height={HEIGHT}>
      {RING_RADII.map((radius) => (
        <Polygon
          key={radius}
          points={toPolygon(areas.map((_, index) => getPoint(index, radius)))}
          fill="none"
          stroke={GRID_COLOR}
        />
      ))}
      {areas.map(({ area }, index) => {
        const end = getPoint(index, RADIUS);
        return <Line key={area} x1={CENTER_X} y1={CENTER_Y} x2={end.x} y2={end.y} stroke={GRID_COLOR} />;
      })}

      <Polygon
        points={toPolygon(setPoints)}
        fill={Colors.accent.primary}
        fillOpacity={0.38}
        stroke={Colors.accent.primary}
        strokeWidth={2.5}
        strokeLinejoin="round"
      />

      {areas.map(({ area, setCount }, index) => {
        const label = getPoint(index, RADIUS + LABEL_GAP);
        // Labels grow away from the chart, except the ones directly above and below it.
        const isCentered = Math.abs(label.x - CENTER_X) < 1;
        const sideAnchor = label.x > CENTER_X ? "start" : "end";
        return (
          <SvgText
            key={area}
            x={label.x}
            // SVG places text by its bottom edge, so nudge it down to line up with the point.
            y={label.y + 4}
            textAnchor={isCentered ? "middle" : sideAnchor}
            fontFamily={Typography.family.primary.semibold}
            fontSize={11}
            fill={setCount > 0 ? Colors.text.primary : Colors.text.secondary}
          >
            {firstLetterToUpperCase(area)}
          </SvgText>
        );
      })}
      {areas.map(({ area, setCount }, index) =>
        setCount > 0 ? (
          <Circle key={area} cx={setPoints[index].x} cy={setPoints[index].y} r={3.5} fill={Colors.accent.primary} />
        ) : null)}
    </Svg>
  );
}
