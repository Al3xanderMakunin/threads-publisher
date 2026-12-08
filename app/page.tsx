import Link from "next/link";

export default function HomePage() {
  return (
    <main id="main-content" className="frame landing" tabIndex={-1}>
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <p className="hero-label">Редакция для Threads</p>
          <h1 id="hero-title">От идеи<br />до поста</h1>
          <p className="hero-description">
            Готовьте публикации для Threads вместе с командой. У каждого проекта своё рабочее пространство.
          </p>
          <Link className="primary-link" href="/account">
            Открыть рабочее пространство <span aria-hidden="true">↗</span>
          </Link>
        </div>
        <figure className="post-example">
          <figcaption>Пример черновика</figcaption>
          <div className="paper">
            <div className="paper-header">
              <span className="paper-avatar" aria-hidden="true">@</span>
              <div><strong>Редакция</strong><small>Threads</small></div>
              <span className="paper-status">Черновик</span>
            </div>
            <blockquote>
              Иногда для хорошего поста достаточно одного вопроса.
              <br /><br />
              Какой совет вы бы дали себе в начале своего проекта?
            </blockquote>
            <div className="paper-footer"><span>Текст публикации</span><span aria-hidden="true">✳</span></div>
          </div>
        </figure>
      </section>
      <section className="getting-started" aria-labelledby="getting-started-title">
        <h2 id="getting-started-title">Начните с команды</h2>
        <p>Создайте пространство для своего проекта или присоединитесь к нему по приглашению.</p>
      </section>
    </main>
  );
}
