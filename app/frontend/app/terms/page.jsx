import LegalPage, { H, P } from '../../components/legal/LegalPage'

export default function TermsPage() {
  return (
    <LegalPage title="Terms of Use" updated="3 December 2026">
      <P>By using NutriAI you agree to these terms. NutriAI is a free service provided as-is, run as a personal project.</P>
      <H>The service</H>
      <P>NutriAI helps you log food, workouts, sleep, water and weight, and gives you AI coaching, targets and recaps based on what you log. The service is free. There is no paid plan and no payment is ever requested.</P>
      <H>Not medical advice</H>
      <P>Calorie targets, TDEE estimates, readiness scores, forecasts and AI chat replies are estimates from your logged data and general nutrition knowledge. They are not medical advice, diagnosis or treatment. If you have a medical condition, are pregnant, or are under 18, talk to a qualified professional before acting on them.</P>
      <H>Your responsibilities</H>
      <P>Use the service for yourself, log honestly, and do not abuse it: no spam in the community, no trying to break in, no uploading anything illegal. Community posts you write are yours, but by posting you allow other signed-in users to see them.</P>
      <H>Availability</H>
      <P>The service may go down, change, or lose data without notice. Keep your own records of anything important — you can export your data anytime from Profile → Danger Zone → Export Data.</P>
      <H>Accounts</H>
      <P>You are responsible for keeping your password safe. We may suspend accounts that abuse the service. Demo accounts are temporary by design and are deleted after 7 days.</P>
      <H>Changes</H>
      <P>These terms may change; the date above shows the last update. Continued use after a change means you accept it.</P>
    </LegalPage>
  )
}
