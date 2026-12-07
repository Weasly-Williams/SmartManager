import Svg, { Circle, Line, Path, Polyline, Rect } from 'react-native-svg';
import { useTheme } from '../theme/ThemeContext';
import type { ThemeColors } from '../theme/colors';

interface IconProps {
  size?: number;
  color?: string;
}

function useIconColor(color: string | undefined, fallback: keyof ThemeColors) {
  const { colors } = useTheme();
  return color ?? colors[fallback];
}

export function ChevronLeftIcon({ size = 18, color }: IconProps) {
  const iconColor = useIconColor(color, 'ink');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polyline
        points="15 18 9 12 15 6"
        stroke={iconColor}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ChevronRightIcon({ size = 18, color }: IconProps) {
  const iconColor = useIconColor(color, 'ink');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polyline
        points="9 18 15 12 9 6"
        stroke={iconColor}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ChevronUpIcon({ size = 14, color }: IconProps) {
  const iconColor = useIconColor(color, 'statusText');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polyline
        points="18 15 12 9 6 15"
        stroke={iconColor}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function ChevronDownIcon({ size = 14, color }: IconProps) {
  const iconColor = useIconColor(color, 'statusText');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polyline
        points="6 9 12 15 18 9"
        stroke={iconColor}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CalendarIcon({ size = 16, color }: IconProps) {
  const iconColor = useIconColor(color, 'ink');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x={3}
        y={4}
        width={18}
        height={18}
        rx={2}
        ry={2}
        stroke={iconColor}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Line x1={16} y1={2} x2={16} y2={6} stroke={iconColor} strokeWidth={2} strokeLinecap="round" />
      <Line x1={8} y1={2} x2={8} y2={6} stroke={iconColor} strokeWidth={2} strokeLinecap="round" />
      <Line x1={3} y1={10} x2={21} y2={10} stroke={iconColor} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function ListIcon({ size = 16, color }: IconProps) {
  const iconColor = useIconColor(color, 'ink');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line x1={8} y1={6} x2={21} y2={6} stroke={iconColor} strokeWidth={2} strokeLinecap="round" />
      <Line x1={8} y1={12} x2={21} y2={12} stroke={iconColor} strokeWidth={2} strokeLinecap="round" />
      <Line x1={8} y1={18} x2={21} y2={18} stroke={iconColor} strokeWidth={2} strokeLinecap="round" />
      <Line x1={3} y1={6} x2={3.01} y2={6} stroke={iconColor} strokeWidth={2} strokeLinecap="round" />
      <Line x1={3} y1={12} x2={3.01} y2={12} stroke={iconColor} strokeWidth={2} strokeLinecap="round" />
      <Line x1={3} y1={18} x2={3.01} y2={18} stroke={iconColor} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function AssistantIcon({ size = 18, color }: IconProps) {
  const iconColor = useIconColor(color, 'ink');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H6l-3 2v-6.5a7.5 7.5 0 1 1 17-3Z"
        stroke={iconColor}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={8} cy={11} r={1} fill={iconColor} />
      <Circle cx={12} cy={11} r={1} fill={iconColor} />
      <Circle cx={16} cy={11} r={1} fill={iconColor} />
    </Svg>
  );
}

export function PersonIcon({ size = 18, color }: IconProps) {
  const iconColor = useIconColor(color, 'ink');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={8} r={4} stroke={iconColor} strokeWidth={2} />
      <Path
        d="M4.5 21a7.5 7.5 0 0 1 15 0"
        stroke={iconColor}
        strokeWidth={2}
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function TrashIcon({ size = 17, color }: IconProps) {
  const iconColor = useIconColor(color, 'muted');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polyline
        points="3 6 5 6 21 6"
        stroke={iconColor}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"
        stroke={iconColor}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Line x1={10} y1={11} x2={10} y2={17} stroke={iconColor} strokeWidth={2} strokeLinecap="round" />
      <Line x1={14} y1={11} x2={14} y2={17} stroke={iconColor} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function PencilIcon({ size = 15, color }: IconProps) {
  const iconColor = useIconColor(color, 'muted');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"
        stroke={iconColor}
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function CheckIcon({ size = 13, color }: IconProps) {
  const iconColor = useIconColor(color, 'white');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Polyline
        points="20 6 9 17 4 12"
        stroke={iconColor}
        strokeWidth={2.75}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function PlusIcon({ size = 22, color }: IconProps) {
  const iconColor = useIconColor(color, 'white');
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Line x1={12} y1={5} x2={12} y2={19} stroke={iconColor} strokeWidth={2} strokeLinecap="round" />
      <Line x1={5} y1={12} x2={19} y2={12} stroke={iconColor} strokeWidth={2} strokeLinecap="round" />
    </Svg>
  );
}

export function BellIcon({ size = 12, color = '#9a9e96' }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M13.73 21a2 2 0 0 1-3.46 0"
        stroke={color}
        strokeWidth={2.2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}
