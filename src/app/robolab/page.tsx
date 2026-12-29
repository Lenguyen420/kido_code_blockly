export default function RoboLabPage() {
  return (
    <section className="relative flex h-dvh min-h-0 w-full flex-col overflow-hidden">
      <iframe src="/robolab/index.html" title="RoboLab Studio" className="block min-h-0 w-full flex-1 border-0" allowFullScreen />
    </section>
  );
}
