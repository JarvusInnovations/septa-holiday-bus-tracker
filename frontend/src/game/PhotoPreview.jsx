import { useEffect, useState } from 'react';

/** The rider's photo (a File or Blob), shown while it's checked or chosen. */
export default function PhotoPreview({ file, className = 'spotter-photo' }) {
  const [shown, setShown] = useState({ file: null, url: null });
  useEffect(() => {
    if (!file) return undefined;
    // Read as a data URL: nothing to revoke, and it outlives a re-render
    const reader = new FileReader();
    reader.onload = () => setShown({ file, url: reader.result });
    reader.readAsDataURL(file);
    return () => reader.abort();
  }, [file]);
  if (shown.file !== file || !shown.url) return <div className={`${className} spotter-photo-waiting`} aria-hidden="true" />;
  return <img className={className} src={shown.url} alt="Your photo" />;
}
