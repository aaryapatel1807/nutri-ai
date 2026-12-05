import LegalPage, { H, P } from '../../components/legal/LegalPage'

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="3 December 2026">
      <P>NutriAI is a free nutrition and fitness tracker. This policy explains what we store and why. It covers the web app only.</P>
      <H>What we collect</H>
      <P><b style={{ color: '#fff' }}>Account:</b> your name, email and password (stored hashed — we cannot read it), plus the profile details you choose to add: age, height, weight, goals, diet and activity level.</P>
      <P><b style={{ color: '#fff' }}>Health logs you create:</b> meals, workouts, sleep, water, weight, badges, recipes and community posts. We only store what you log.</P>
      <P><b style={{ color: '#fff' }}>Optional connections:</b> if you connect Google Fit, we store the access tokens needed to sync your workouts, sleep and weight from Google. You can disconnect at any time from Profile.</P>
      <P><b style={{ color: '#fff' }}>On your device:</b> sign-in tokens and small preferences (theme, recent foods, today&apos;s soreness) are kept in your browser&apos;s local storage.</P>
      <H>What we do with it</H>
      <P>Your data powers your own dashboard, coach targets, readiness score and recaps. We do not sell your data, show you ads, or share your logs with anyone else. Community posts are visible to other signed-in users by design — that is the only thing you share.</P>
      <H>Demo accounts</H>
      <P>Trying the demo creates a fresh, private guest account. Nothing you log in a demo is shared with other guests. The demo starts empty — you enter your own weight and goal in onboarding, and nothing is pre-filled for you. You can load a sample week (clearly labelled as sample data) anytime from Profile → Danger Zone → Load sample data, and wipe a demo back to empty from Reset demo. Demo accounts and everything in them are deleted automatically after 7 days.</P>
      <H>Your controls</H>
      <P>You can export your profile, meals, workouts, water and sleep as JSON from Profile → Danger Zone → Export Data. You can wipe everything you have logged from Profile → Danger Zone → Reset All Data, and permanently delete your account — including all your meals, workouts, posts and logs — from Profile → Danger Zone → Delete Account. Deleting your account cannot be undone.</P>
      <H>Security</H>
      <P>Passwords are hashed, sign-in sessions use short-lived tokens with rotating refresh tokens, and password-reset links are single-use and expire after one hour. No system is perfect — if you notice anything wrong with your account, change your password immediately from the sign-in page&apos;s reset flow.</P>
    </LegalPage>
  )
}
