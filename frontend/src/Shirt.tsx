export function Shirt({ position, muted = false }: { position: number; muted?: boolean }) {
  return <svg className={`shirt shirt-${position} ${muted ? 'muted' : ''}`} viewBox="0 0 48 48" aria-hidden="true">
    <path d="M15 7 6 12 2 23l9 4 3-6v21h20V21l3 6 9-4-4-11-9-5c-2 7-16 7-18 0Z" />
    <path className="shirt-line" d="M19 12v28m10-28v28" /><path className="shirt-neck" d="M17 8c2 7 12 7 14 0" />
  </svg>;
}
