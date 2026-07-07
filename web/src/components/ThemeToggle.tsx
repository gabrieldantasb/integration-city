import type { ThemeSetting } from '../store';

interface Props {
  setting: ThemeSetting;
  onChange: (setting: ThemeSetting) => void;
}

const OPTIONS: Array<{ value: ThemeSetting; label: string; title: string }> = [
  { value: 'day', label: '☀', title: 'Day' },
  { value: 'auto', label: 'A', title: 'Auto (follows local time)' },
  { value: 'night', label: '☾', title: 'Night' },
];

export default function ThemeToggle({ setting, onChange }: Props) {
  return (
    <div className="theme-toggle" role="radiogroup" aria-label="Theme">
      {OPTIONS.map((opt) => (
        <button
          key={opt.value}
          role="radio"
          aria-checked={setting === opt.value}
          className={setting === opt.value ? 'active' : ''}
          title={opt.title}
          onClick={() => onChange(opt.value)}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
