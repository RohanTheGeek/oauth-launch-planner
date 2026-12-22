import Link from "next/link";

export default function NotFound() {
  return (
    <section>
      <h1>This guide does not exist</h1>
      <p className="lead">Check the link, or <Link href="/">plan a launch for another app</Link>.</p>
    </section>
  );
}
