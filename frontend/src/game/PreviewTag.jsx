import { useContext } from 'react';
import { TagLabel } from './tagContext';

/** A small tag on the game's own screens: a preview not yet open to everyone, or a tester's override. */
export default function PreviewTag() {
  const label = useContext(TagLabel);
  return (
    <span
      className={label === 'Test' ? 'spotter-preview-tag spotter-test-tag' : 'spotter-preview-tag'}
      title={label === 'Test' ? 'Test mode: catches here never count' : 'Only people with the preview link see the game'}
    >
      {label}
    </span>
  );
}
