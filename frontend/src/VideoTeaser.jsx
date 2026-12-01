import { useEffect, useRef, useState } from 'react';
import './VideoTeaser.css';

function formatDuration(seconds) {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(Math.round(seconds % 60)).padStart(2, '0')}`;
}

/**
 * A preview of the "about" video that opens a player when tapped.
 *
 * The player itself is only loaded once someone asks for it, so the video
 * costs nothing for visitors who just want the map. The preview picture and
 * length come from Vimeo; if they can't be fetched the button still works.
 */
export default function VideoTeaser({ video }) {
  const [details, setDetails] = useState(null);
  const [open, setOpen] = useState(false);
  const dialogRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`https://vimeo.com/api/oembed.json?width=640&url=${encodeURIComponent(video.url)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((json) => {
        if (!cancelled && json?.thumbnail_url) {
          setDetails({ thumbnail: json.thumbnail_url, duration: json.duration || null });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [video.url]);

  // The native dialog handles Escape, focus and the backdrop
  useEffect(() => {
    if (open) dialogRef.current?.showModal();
  }, [open]);

  return (
    <>
      <button className="video-teaser" onClick={() => setOpen(true)}>
        <span
          className="video-teaser-thumb"
          style={details ? { backgroundImage: `url("${details.thumbnail}")` } : undefined}
        >
          <span className="video-teaser-play" aria-hidden="true">▶</span>
          {details?.duration && (
            <span className="video-teaser-duration">{formatDuration(details.duration)}</span>
          )}
        </span>
        <span className="video-teaser-title">{video.title}</span>
      </button>

      {open && (
        <dialog
          ref={dialogRef}
          className="video-dialog"
          aria-label={video.title}
          onClose={() => setOpen(false)}
          onClick={(event) => {
            // A click on the backdrop lands on the dialog element itself
            if (event.target === dialogRef.current) dialogRef.current.close();
          }}
        >
          <div className="video-dialog-frame">
            <iframe
              src={`${video.embedUrl}?autoplay=1&dnt=1`}
              title={video.title}
              allow="autoplay; fullscreen; picture-in-picture"
              allowFullScreen
            />
          </div>
          <div className="video-dialog-bar">
            <a href={video.url} target="_blank" rel="noopener noreferrer">
              Watch on Vimeo
            </a>
            <button onClick={() => dialogRef.current.close()}>Close</button>
          </div>
        </dialog>
      )}
    </>
  );
}
