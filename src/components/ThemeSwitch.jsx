import { useEffect, useState } from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';
import { getThemeChoice, setThemeChoice, onThemeChange } from '../lib/theme';

const OPTIONS = [
  { id: 'light', label: 'Light theme', Icon: Sun },
  { id: 'dark', label: 'Dark theme', Icon: Moon },
  { id: 'auto', label: 'Match my phone', Icon: Monitor },
];

// Three small icon buttons: sun = light, moon = dark, screen = follow the phone.
// The choice is shared with the main site, sign-in and the dashboard.
export default function ThemeSwitch({ className = '' }) {
  const [choice, setChoice] = useState(getThemeChoice());
  useEffect(() => onThemeChange((c) => setChoice(c)), []);
  return (
    <div role="group" aria-label="Theme" className={`inline-flex rounded-lg border border-kxfg/12 p-0.5 gap-0.5 ${className}`}>
      {OPTIONS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={choice === id}
          onClick={() => setThemeChoice(id)}
          className={`w-8 h-7 grid place-items-center rounded-md transition-colors ${choice === id ? 'bg-kxfg/10 text-kxfg' : 'text-kxmist hover:text-kxfg'}`}
        >
          <Icon size={14} />
        </button>
      ))}
    </div>
  );
}
