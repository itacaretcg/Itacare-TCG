/** Avatar único da aplicação: foto do usuário ou a inicial do nome sobre o azul da marca. */
export default function Avatar({ name, src, size = 'md' }: { name: string; src?: string | null; size?: 'sm' | 'md' | 'lg' }) {
  const initial = name.trim().charAt(0).toUpperCase() || '?';
  return <span className={`avatar-initial avatar-${size}`}>{src ? <img src={src} alt="" /> : initial}</span>;
}
