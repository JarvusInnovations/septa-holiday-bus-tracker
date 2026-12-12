/** A vehicle's theme name tag, in the theme's own colors, as drawn on the map. */
export default function TagPill({ tag }) {
  const style = {
    background: tag.stripes
      ? `repeating-linear-gradient(135deg, ${tag.bg} 0 6px, ${tag.stripes} 6px 10px)`
      : tag.bg,
    color: tag.fg,
    borderColor: tag.border,
  };
  return (
    <span className="spotter-tag" style={style}>
      <span className={tag.stripes ? 'spotter-tag-text spotter-tag-backed' : 'spotter-tag-text'} style={tag.stripes ? { background: tag.bg } : undefined}>
        {tag.text}
      </span>
    </span>
  );
}
