import { NextResponse } from 'next/server';
import { z } from 'zod';

export const runtime = 'nodejs';

const feedbackSchema = z
  .object({
    type: z.enum(['bug', 'feature']),
    title: z.string().trim().min(1).max(100),
    description: z.string().trim().min(10).max(1500),
    page: z
      .string()
      .trim()
      .min(1)
      .max(2048)
      .startsWith('/')
      .refine(value => !value.startsWith('//')),
  })
  .strict();

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'O pedido não contém JSON válido.' }, { status: 400 });
  }

  const parsed = feedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Preenche os campos de feedback corretamente.' },
      { status: 400 }
    );
  }

  const notionToken = process.env.NOTION_API_KEY;
  const databaseId = process.env.NOTION_DATABASE_ID;
  if (!notionToken || !databaseId) {
    console.error('Notion feedback integration is not configured.');
    return NextResponse.json(
      { error: 'O envio de feedback ainda não está configurado.' },
      { status: 503 }
    );
  }

  const feedback = parsed.data;
  try {
    const response = await fetch('https://api.notion.com/v1/pages', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${notionToken}`,
        'Notion-Version': '2025-09-03',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        parent: { database_id: databaseId },
        properties: {
          Name: { title: [{ text: { content: feedback.title } }] },
          Type: { select: { name: feedback.type === 'bug' ? 'Bug' : 'Feature' } },
          Description: { rich_text: [{ text: { content: feedback.description } }] },
          Page: { rich_text: [{ text: { content: feedback.page } }] },
        },
      }),
    });

    if (!response.ok) {
      const details = await response.text();
      console.error('Notion rejected a feedback submission:', response.status, details);
      return NextResponse.json(
        { error: 'O Notion não aceitou o feedback. Verifica a configuração da tabela.' },
        { status: 502 }
      );
    }

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error) {
    console.error('Failed to submit feedback to Notion:', error);
    return NextResponse.json(
      { error: 'Não foi possível contactar o Notion. Tenta novamente.' },
      { status: 502 }
    );
  }
}
