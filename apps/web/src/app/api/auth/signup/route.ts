import { NextResponse } from 'next/server';

export async function POST() {
  return NextResponse.json(
    {
      error: 'Email signup has been disabled. Please register using your WhatsApp mobile number.',
    },
    { status: 410 }
  );
}
