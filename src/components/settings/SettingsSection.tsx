import { ReactNode } from "react";

export default function SettingsSection({
  title,
  description,
  children,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="card p-4 flex flex-col gap-3">
      <div>
        <h2 className="font-bold tracking-tight">{title}</h2>
        {description && (
          <p className="mt-0.5 text-sm text-text-muted">{description}</p>
        )}
      </div>
      {children}
    </section>
  );
}
