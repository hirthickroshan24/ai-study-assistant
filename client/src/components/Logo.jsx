import { Link } from 'react-router-dom';
import Icon from './Icon.jsx';

export default function Logo({ light = false }) {
  return (
    <Link to="/" className={`tap flex items-center gap-2.5 text-base font-bold tracking-tight ${light ? 'text-white' : 'text-slate-900'}`}>
      <span className={`flex h-9 w-9 items-center justify-center rounded-xl ${light ? 'bg-white/15 text-white' : 'bg-gradient-to-br from-indigo-600 to-violet-600 text-white'}`}>
        <Icon name="sparkle" />
      </span>
      AI Study Assistant
    </Link>
  );
}
