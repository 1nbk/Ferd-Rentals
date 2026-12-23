'use client';

export default function ErrorPage() {
  return (
    <div role="alert" className="mx-auto max-w-[1440px] px-5 pt-24 md:px-[5vw]">
      <h1 className="title text-[44px]">Something went wrong</h1>
      <p className="mt-4 text-lg">Please check your connection and try again.</p>
      <button type="button" onClick={() => window.location.reload()} className="pill mt-6">Try again</button>
    </div>
  );
}
