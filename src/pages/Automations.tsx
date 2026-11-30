import { useEffect } from 'react';
import { Workflow } from 'lucide-react';
import { PageHeader, Card, Empty } from '../components/ui';

export default function AutomationsPage() {
  useEffect(() => {
    document.title = 'Automations · 180news Newsroom CMS';
  }, []);
  return (
    <>
      <PageHeader
        eyebrow="Desk"
        title="Automations"
        description="Recurring tasks and rules that run on their own."
      />
      <Card>
        <Empty
          icon={<Workflow className="h-8 w-8" />}
          title="Automations are not connected yet"
        >
          Scheduled rules and recurring tasks are not wired to the newsroom database. They will appear here once the feature is connected.
        </Empty>
      </Card>
    </>
  );
}
