import Link from "next/link";
import { ChevronLeft, Settings2, ArrowUpRight } from "lucide-react";
export default function Section({
  title,
  hint,
  image,
  back = "dashboard",
  links = [],
}) {
  return (
    <header className="section-head">
      <div className="rail">
        <Link href={"/miniapp/" + back} aria-label="Назад">
          <ChevronLeft />
        </Link>
        <Link href="/miniapp/settings" aria-label="Настройки">
          <Settings2 size={20} />
        </Link>
      </div>
      <div className="headline">
        <div>
          <h1>{title}</h1>
          <p>{hint}</p>
        </div>
        {image && <img src={"/studio/" + image + ".webp"} alt="" />}
      </div>
      {links.length > 0 && (
        <div className="shortcuts">
          {links.map(([route, text]) => (
            <Link key={route} href={"/miniapp/" + route}>
              {text}
              <ArrowUpRight size={16} />
            </Link>
          ))}
        </div>
      )}
    </header>
  );
}
