import LegalPage, { H, P } from '../../components/legal/LegalPage'

export default function HelpPage() {
  return (
    <LegalPage title="Help & FAQ" updated="3 December 2026">
      <H>Getting started</H>
      <P><b style={{ color: '#fff' }}>Create an account</b> from the sign-in page, then finish onboarding: your age, height, weight and goal. Your calorie and macro targets are computed from those numbers — they are personal, not a flat 2,000 kcal for everyone.</P>
      <P><b style={{ color: '#fff' }}>Just looking?</b> Tap &ldquo;Try demo&rdquo; on the sign-in page. It opens a fresh, private guest account that starts empty — you enter your own weight and goal first, then log your own meals and workouts. A sample week is available from Profile → Danger Zone → Load sample data (labelled as sample data), and you can clear the demo anytime from Reset demo. Nothing you log is shared with other guests.</P>
      <H>Logging food</H>
      <P><b style={{ color: '#fff' }}>Search:</b> Meal Logger → search the food database (including ~300 Indian foods) and tap to log. <b style={{ color: '#fff' }}>Barcode:</b> scan a packaged product to pull its real nutrition. <b style={{ color: '#fff' }}>Photo:</b> take a picture of your plate and the AI estimates calories and macros. <b style={{ color: '#fff' }}>Voice:</b> tap the mic and say what you ate.</P>
      <P>If a save fails, the meal is <b style={{ color: '#fff' }}>not</b> added to your totals — check the error shown and try again instead of assuming it saved.</P>
      <H>Weight, sleep and workouts</H>
      <P>Log weight from the Dashboard, Profile or Coach page — the trend chart updates from your history. Log sleep from the Coach page; it feeds your readiness score. Finish a workout with the Finish button (tap twice to confirm) and it saves to your account.</P>
      <H>Readiness score</H>
      <P>Your morning score blends last night&apos;s sleep, recent training and the soreness you log that day. A part you have not logged is left out — never guessed. A day with no training is not counted as perfectly recovered.</P>
      <H>I forgot my password</H>
      <P>On the sign-in page tap &ldquo;Forgot password?&rdquo;, enter your email, and open the reset link we send. Links work for one hour and only once.</P>
      <H>Streaks and badges</H>
      <P>Log at least one meal a day to keep your streak alive. Badges unlock for real milestones (first meal, first workout, streaks) and show on your Achievements page with the XP you earned.</P>
      <H>Your data</H>
      <P>Export everything (profile, meals, workouts, water, sleep) as JSON from Profile → Danger Zone → Export Data. Demo data resets from the same section.</P>
      <H>Something is broken?</H>
      <P>Try signing out and back in first — most display glitches are stale local data. If a page crashes on reload, note the page name and what you tapped, and report it through the Community page so it can be fixed.</P>
    </LegalPage>
  )
}
