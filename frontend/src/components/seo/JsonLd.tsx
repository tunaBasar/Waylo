import { jsonLdText } from '@/lib/seo';

/** D131: schema.org data as JSON-LD; jsonLdText escapes "<", ">" and "&", so business text cannot close the tag. */
export function JsonLd({ data }: { data: Record<string, unknown> }) {
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLdText(data) }} />;
}
