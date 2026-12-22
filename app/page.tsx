import Link from "next/link";
import { Ask } from "../components/ask.tsx";
import { AUDIENCES } from "../lib/questions.ts";
import { LIBRARY } from "../lib/library.ts";
import { outlook } from "../lib/outlook.ts";
import { APPROVAL_NAME, AUDIENCE_NAME, formatDate, LEVEL_NAME } from "../lib/words.ts";

export default function Home() {
  return (
    <>
      <Ask library={LIBRARY.map(({ slug, app, aliases }) => ({ slug, app, aliases }))} />
      <section>
        <h2>Ready to read</h2>
        <p className="lead">What stands between you and launch depends on who needs to connect.</p>
        <table className="library">
          <thead>
            <tr><th scope="col">App</th>{AUDIENCES.map((a) => <th key={a} scope="col">{AUDIENCE_NAME[a]}</th>)}<th scope="col">Checked</th></tr>
          </thead>
          <tbody>
            {LIBRARY.map((g) => (
              <tr key={g.slug}>
                <th scope="row"><Link href={`/guides/${g.slug}`}>{g.app}</Link></th>
                {AUDIENCES.map((a) => (
                  <td key={a} data-label={AUDIENCE_NAME[a]}>
                    <Link href={`/guides/${g.slug}?for=${a}`} className={`verdict verdict-${g.routes[a].approval}`}>{APPROVAL_NAME[g.routes[a].approval]}</Link>
                    {g.routes[a].approval !== "unknown" && <span className="level">{LEVEL_NAME[outlook(g, a).level]}</span>}
                  </td>
                ))}
                <td data-label="Checked">{formatDate(g.checkedAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
