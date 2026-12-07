import { iconSvg, type IconName } from '@/lib/icons';

/** Renders one of our own constant SVG icons (never user input). */
export default function Icon({ name, size = 20 }: { name: IconName; size?: number }) {
  return <span className="icon" dangerouslySetInnerHTML={{ __html: iconSvg(name, size) }} />;
}
