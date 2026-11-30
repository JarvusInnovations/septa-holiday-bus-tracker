import './ComingSoon.css';
import VideoTeaser from './VideoTeaser';

export default function ComingSoon({ video }) {
  return (
    <div className="coming-soon">
      <div className="coming-soon-card">
        <div className="coming-soon-emoji" aria-hidden="true">🎄🚌🎁</div>
        <h1>Coming Soon!</h1>
        <p>
          This year's Festibuses haven't hit the streets yet. Check back soon
          to track SEPTA's decorated holiday buses and trolleys live!
        </p>
        {video && <VideoTeaser video={video} />}
      </div>
    </div>
  );
}
