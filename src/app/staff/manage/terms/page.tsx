import type { Metadata } from 'next';
import { publishTerms } from '@/actions/superadmin';
import { ActionForm, Area, Tick } from '@/components/form';
import { Message } from '@/components/message';
import { Panel } from '@/components/simple-page';
import { Fold, Section, StaffPage } from '@/components/staff';
import { loadTerms, requireSuperadmin } from '@/lib/manage';
import { dayText } from '@/lib/staff-text';

export const metadata: Metadata = { title: 'Terms' };

export default async function ManageTerms() {
  await requireSuperadmin('/staff/manage/terms');
  const versions = await loadTerms();
  const current = versions[0];
  return (
    <StaffPage title="Terms" tab="Manage" back={{ href: '/staff/manage', label: 'Back to Manage' }}>
      {current.is_placeholder && <Message title="The terms are only a placeholder."><p>Replace them with your real terms before the website opens.</p></Message>}
      <ActionForm action={publishTerms} button="Publish new version" bar={false} main>
        <Panel>
          <Area name="body" label="Terms and conditions" hint="Paste your text. Empty lines are kept." value={current.body} rows={14} maxLength={100000} />
          <Tick name="placeholder" ticked={current.is_placeholder}>This is only a placeholder</Tick>
        </Panel>
        <p className="px-2">Everyone who books after this must accept the new version. You can&apos;t change or delete a published version, but you can publish another.</p>
      </ActionForm>
      <Section title="All versions" count={versions.length}>
        {versions.map((terms) => (
          <Fold key={terms.id} title={`Version ${terms.version}${terms === current ? ', in use' : ''}`}>
            <div className="glass rounded-[28px] px-5 py-4">
              <p className="text-soft">{dayText(terms.published_at)}{terms.profiles && `, ${terms.profiles.full_name}`}{terms.is_placeholder && ', placeholder'}</p>
              <p className="mt-2 whitespace-pre-line break-words">{terms.body}</p>
            </div>
          </Fold>
        ))}
      </Section>
    </StaffPage>
  );
}
