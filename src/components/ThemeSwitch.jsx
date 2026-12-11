import { useEffect, useState } from 'react';
import { Sun, Moon, Monitor } from 'lucide-react';
import { getThemeChoice, setThemeChoice, onThemeChange } from '../lib/theme';

const OPTIONS = [
  { id: 'light', label: 'Light theme', Icon: Sun },
  { id: 'dark', label: 'Dark theme', Icon: Moon },
  { id: 'auto', label: 'Match my phone', Icon: Monitor },
];

// Three icon buttons: sun = light, moon = dark, screen = follow the phone.
export default function ThemeSwitch({ className = '' }) {
  const [choice, setChoice] = useState(getThemeChoice());
  useEffect(() => onThemeChange((c) => setChoice(c)), []);
  return (
    <div role="group" aria-label="Theme" className={`flex w-full rounded-xl border border-kxfg/12 p-0.5 gap-0.5 ${className}`}>
      {OPTIONS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={choice === id}
          onClick={() => setThemeChoice(id)}
          className={`flex-1 min-h-9 grid place-items-center rounded-[10px] transition-colors ${choice === id ? 'bg-kxfg/10 text-kxfg' : 'text-kxmist hover:text-kxfg'}`}
        >
          <Icon size={16} />
        </button>
      ))}
    </div>
  );
}
