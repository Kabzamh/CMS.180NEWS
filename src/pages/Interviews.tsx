import { useEffect } from 'react';
import { Mic } from 'lucide-react';
import { PageHeader, Card, Empty } from '../components/ui';

export default function InterviewsPage() {
  useEffect(() => {
    document.title = 'Interview Recorder · 180news Newsroom CMS';
  }, []);
  return (
    <>
      <PageHeader
        eyebrow="Desk"
        title="Interview Recorder"
        description="Record interviews and transcribe them into story clips."
      />
      <Card>
        <Empty
          icon={<Mic className="h-8 w-8" />}
          title="Interview recording is not connected yet"
        >
          The recording pipeline is not wired to the newsroom database. Recorded interviews will appear here once the feature is connected.
        </Empty>
      </Card>
    </>
  );
}
