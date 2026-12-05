'use client';

import { useState, type ReactNode } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/routing';
import { HomeIntroVideo } from '@/components/home/HomeIntroVideo';
import {
  SELL_PRIVATELY_INTRO_CATALOG_PATH,
  type HomeIntroCatalog,
} from '@/lib/home-intro-video';
import {
  getSellPrivatelyBenefits,
  getSellPrivatelyLedger,
  getSellPrivatelySteps,
  type PromiseEntry,
  showMediazioneBoundary,
  showMediazioneFallback,
  showSavingsFallback,
  showSavingsFigures,
} from '@/lib/sell-privately';
import { SellPrivatelySavingsSlider } from './SellPrivatelySavingsSlider';
import { SellerIntroFilm } from './SellerIntroFilm';
import { CommunitySocial } from '@/components/CommunitySocial';
import './sell-privately.css';

type FaqItem = { q: string; a: string };

function StatusChip({ status, liveLabel, comingLabel }: {
  status: PromiseEntry['status'];
  liveLabel: string;
  comingLabel: string;
}) {
  const label = status === 'live' ? liveLabel : comingLabel;
  const kind = status === 'live' ? 'live' : 'coming';
  return (
    <span
      className={`sp-chip sp-chip--${kind}`}
      role="status"
      aria-label={label}
    >
      {label}
    </span>
  );
}

type Props = {
  introCatalog: HomeIntroCatalog;
  contact?: ReactNode;
};

export function SellPrivatelyPage({ introCatalog, contact }: Props) {
  const t = useTranslations('sellPrivately');
  const locale = useLocale();
  const [filmOpen, setFilmOpen] = useState(false);
  const ledger = getSellPrivatelyLedger();
  const steps = getSellPrivatelySteps(ledger);
  const benefits = getSellPrivatelyBenefits(ledger);
  const faq = t.raw('faq.items') as FaqItem[];
  const figuresLive = showSavingsFigures(ledger);
  const figuresFallback = showSavingsFallback(ledger);
  const mediazioneLive = showMediazioneBoundary(ledger);
  const mediazioneFallback = showMediazioneFallback(ledger);

  return (
    <div className="sp">
      <header className="sp-hero">
        <div className="sp-wrap sp-hero-grid">
          <div className="sp-hero-copy">
            <p className="sp-brand">EasyCasa</p>
            <h1 className="sp-display">{t('hero.title')}</h1>
            <p className="sp-lead">{t('hero.lead')}</p>
            <div className="sp-actions">
              <Link className="sp-btn sp-btn--primary" href="/add">
                {t('hero.ctaPrimary')}
              </Link>
              <button type="button" className="sp-btn sp-btn--ghost" onClick={() => setFilmOpen(true)}>
                {t('hero.ctaFilm')}
              </button>
              <a className="sp-btn sp-btn--ghost" href="#how">
                {t('hero.ctaSecondary')}
              </a>
            </div>
          </div>
          <HomeIntroVideo
            locale={locale}
            title={t('hero.videoTitle')}
            langLabel={t('hero.videoLangLabel')}
            catalog={introCatalog}
            catalogPath={SELL_PRIVATELY_INTRO_CATALOG_PATH}
            langsLabelId="sp-video-langs-label"
          />
        </div>
      </header>

      {figuresLive || figuresFallback ? (
        <section className="sp-section sp-savings" aria-labelledby="sp-savings-title">
          <div className="sp-wrap">
            <p className="sp-kicker">{t('savings.kicker')}</p>
            <h2 id="sp-savings-title" className="sp-display">
              {figuresLive ? t('savings.title') : t('savings.neutralTitle')}
            </h2>
            {figuresLive ? (
              <>
                <p className="sp-body">
                  {t('savings.bodyBefore')}{' '}
                  <span className="sp-datum sp-est">{t('savings.figure')}</span>
                  {t('savings.bodyAfter')}
                </p>
                <SellPrivatelySavingsSlider />
                <p className="sp-fn">
                  <sup>*</sup> {t('savings.footnote')}
                </p>
              </>
            ) : (
              <p className="sp-body">{t('savings.neutralBody')}</p>
            )}
          </div>
        </section>
      ) : null}

      <section id="how" className="sp-section" aria-labelledby="sp-how-title">
        <div className="sp-wrap">
          <p className="sp-kicker">{t('how.kicker')}</p>
          <h2 id="sp-how-title" className="sp-display">
            {t('how.title')}
          </h2>
          <ol className="sp-steps">
            {steps.map((step, index) => (
              <li key={step.id} className="sp-step">
                <div className="sp-step-head">
                  <span className="sp-step-num" aria-hidden>
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <StatusChip
                    status={step.status}
                    liveLabel={t('tags.live')}
                    comingLabel={t('tags.coming')}
                  />
                </div>
                <h3>{t(`how.steps.${step.id}.title`)}</h3>
                <p>{t(`how.steps.${step.id}.body`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="sp-section sp-benefits" aria-labelledby="sp-benefits-title">
        <div className="sp-wrap">
          <p className="sp-kicker">{t('benefits.kicker')}</p>
          <h2 id="sp-benefits-title" className="sp-display">
            {t('benefits.title')}
          </h2>
          <p className="sp-sub">{t('benefits.sub')}</p>
          <ul className="sp-grid">
            {benefits.map((b) => (
              <li key={b.id} className="sp-tile">
                <div className="sp-tile-head">
                  <span className="sp-tile-id">{b.id}</span>
                  <StatusChip
                    status={b.status}
                    liveLabel={t('tags.live')}
                    comingLabel={t('tags.coming')}
                  />
                </div>
                <h3>{t(`benefits.items.${b.id}.title`)}</h3>
                <p>{t(`benefits.items.${b.id}.body`)}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {mediazioneLive ? (
        <section className="sp-section sp-not" aria-labelledby="sp-not-title">
          <div className="sp-wrap">
            <p className="sp-kicker">{t('not.kicker')}</p>
            <h2 id="sp-not-title" className="sp-display">
              {t('not.title')}
            </h2>
            <p className="sp-body">{t('not.body')}</p>
          </div>
        </section>
      ) : mediazioneFallback ? (
        <section className="sp-section sp-not sp-not--fallback" aria-labelledby="sp-not-title">
          <div className="sp-wrap">
            <p className="sp-kicker">{t('not.kicker')}</p>
            <h2 id="sp-not-title" className="sp-display">
              {t('not.fallbackTitle')}
            </h2>
            <p className="sp-body">{t('not.fallbackBody')}</p>
          </div>
        </section>
      ) : null}

      <section id="intro" className="sp-section sp-film-section" aria-labelledby="sp-film-title">
        <div className="sp-wrap">
          <p className="sp-kicker">{t('film.kicker')}</p>
          <h2 id="sp-film-title" className="sp-display">
            {t('film.title')}
          </h2>
          <SellerIntroFilm fullscreenOpen={filmOpen} onFullscreenOpenChange={setFilmOpen} />
        </div>
      </section>

      <section className="sp-section" aria-labelledby="sp-faq-title">
        <div className="sp-wrap">
          <p className="sp-kicker">{t('faq.kicker')}</p>
          <h2 id="sp-faq-title" className="sp-display">
            {t('faq.title')}
          </h2>
          <div className="sp-faq">
            {faq.map((item) => (
              <details key={item.q} className="sp-faq-item">
                <summary>{item.q}</summary>
                <p>{item.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      <section className="sp-final">
        <div className="sp-wrap">
          <h2 className="sp-display">{t('final.title')}</h2>
          <p>{t('final.body')}</p>
          <Link className="sp-btn sp-btn--primary" href="/add">
            {t('final.cta')}
          </Link>
        </div>
      </section>

      {contact}
      <footer className="sp-foot">
        <div className="sp-wrap">
          <CommunitySocial locale={locale} kind="follow" headingId="soc-sell" />
          <p>
            {t('foot.privacyBefore')}{' '}
            <Link href="/legal/privacy">{t('foot.privacyLink')}</Link>
            {t('foot.privacyAfter')}
          </p>
          <p>
            <Link href="/privacy">{t('foot.myData')}</Link> ·{' '}
            <Link href="/legal/mediation">{t('foot.mediation')}</Link>
          </p>
        </div>
      </footer>
    </div>
  );
}
