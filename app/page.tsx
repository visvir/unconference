"use client";

import DemoLink from "@/components/DemoLink";
import WeekStrip from "@/components/WeekStrip";
import RomChart from "@/components/RomChart";
import ActivityWidget from "@/components/ActivityWidget";
import ShareProgress from "@/components/ShareProgress";
import TodayPlan from "@/components/TodayPlan";
import Cautions from "@/components/Cautions";
import { firstSession, lastSession } from "@/lib/history";
import { useActivePatient } from "@/lib/useActivePatient";
import { cautionsFor, phaseForWeek } from "@/lib/protocol";

export default function Home() {
  const { data: patient, isSample } = useActivePatient();
  const { profile, sessions, todayPlan, week } = patient;
  const cautions = cautionsFor(phaseForWeek(profile.weeksPostOp), {
    graft: profile.graft,
    meniscusRepair: profile.meniscusRepair,
  });
  // Real profiles start with zero sessions; every access below is guarded.
  const first = firstSession(sessions);
  const last = lastSession(sessions);
  const gain = first && last ? last.flexionDeg - first.flexionDeg : 0;

  return (
    <main className="mx-auto w-full max-w-md flex-1 px-4 py-4">
      <header className="card-dark">
        <p className="eyebrow text-volt">ACL co-pilot</p>
        <h1 className="h-display mt-2 text-4xl text-white">Hi {profile.name.split(" ")[0]} 👋</h1>
        <p className="mt-2 text-sm text-white/70">
          Week {profile.weeksPostOp} after ACL reconstruction · {profile.graft} graft · {profile.surgicalLeg} knee ·
          meniscus repair: {profile.meniscusRepair ? "yes" : "no"}
        </p>
        <div className="mt-5 grid grid-cols-3 gap-2">
          <div className="min-w-0 rounded-2xl bg-ink-soft p-3">
            <p className="eyebrow text-white/60">Week</p>
            <p className="stat-num mt-2 text-3xl">{profile.weeksPostOp}</p>
          </div>
          <div className="min-w-0 rounded-2xl bg-ink-soft p-3">
            <p className="eyebrow text-white/60">Knee bend</p>
            {first && last ? (
              <>
                <p className="stat-num mt-2 text-3xl">{last.flexionDeg}°</p>
                <p className="mt-1 text-[11px] font-semibold leading-tight text-volt">{first.date === last.date ? "First measurement" : `+${gain}° since ${new Date(first.date).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" })}`}</p>
              </>
            ) : (
              <>
                <p className="stat-num mt-2 text-3xl">—</p>
                <p className="mt-1 text-[11px] font-semibold leading-tight text-volt">First photo starts your chart</p>
              </>
            )}
          </div>
          <div className="min-w-0 rounded-2xl bg-ink-soft p-3">
            <p className="eyebrow text-white/60">Pain</p>
            <p className="stat-num mt-2 text-3xl">{last ? `${last.pain}/10` : "—"}</p>
          </div>
        </div>
        {last ? (
          <p className="mt-3 text-xs text-white/70">{last.extensionDeg === 0 ? "Fully straight" : `Lacking ${last.extensionDeg}° of full straightening`} · pain yesterday {last.pain}/10</p>
        ) : (
          <p className="mt-3 text-xs text-white/70">Your knee bend and pain will show here after your first measurement.</p>
        )}
      </header>

      {isSample ? (
        <div className="card-ghost mt-4 flex items-center justify-between gap-3">
          <p className="text-sm text-mute">Showing the sample recovery. Yours lives only in this browser.</p>
          <DemoLink href="/start" className="btn btn-quiet">Make it mine</DemoLink>
        </div>
      ) : (
        <p className="mt-4 text-center text-xs text-mute">
          Using your details · <DemoLink href="/start" className="link">Switch profile</DemoLink>
        </p>
      )}

      <div className="mt-4">{week && <WeekStrip week={week} />}</div>

      <section className="card mt-4">
        <div className="flex items-baseline justify-between">
          <h2 className="eyebrow text-mute">Knee bend (flexion)</h2>
          <span className="text-xs text-mute">last 3 weeks</span>
        </div>
        <RomChart sessions={sessions} hideToday={!isSample} />
        <DemoLink href="/progress" className="btn btn-quiet mt-3">
          🗺 My recovery journey
        </DemoLink>
      </section>

      {last?.note && (
        <p className="mt-4 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="font-semibold">Yesterday:</span> {last.note}
        </p>
      )}

      <section className="card mt-4">
        <h2 className="eyebrow text-mute">Today&apos;s planned workout</h2>
        {todayPlan.length === 0 ? (
          <>
            <p className="h-display mt-2 text-2xl">Rest day today</p>
            <p className="mt-2 text-sm leading-relaxed text-mute">
              Nothing on the plan — a short walk and icing are plenty. Mention anything new to your physio.
            </p>
          </>
        ) : (
          <TodayPlan planned={todayPlan} />
        )}
      </section>
      <Cautions isSample={isSample} cautions={cautions} />
      <DemoLink href="/notes" className="btn btn-quiet mt-3">
        📋 Add my physio&apos;s advice
      </DemoLink>

      <DemoLink href="/check" className="btn btn-primary mt-6">
        📈 Check my progress
      </DemoLink>
      <p className="note mt-2 text-center">Squat form · knee bend</p>
      <DemoLink href="/checkin" className="btn btn-secondary mt-3">
        📝 Daily check-in → today&apos;s plan
      </DemoLink>
      <ActivityWidget />
      <ShareProgress patient={patient} compact />
      <p className="note mt-3 text-center">
        Observations to discuss with your physio or surgeon, not a diagnosis.
      </p>
    </main>
  );
}
