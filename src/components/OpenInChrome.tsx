import React from 'react';
import { cannotSave, chromeLink } from '../utils/saveFile';

/** Shown inside apps whose browser can't save files. */
export const OpenInChrome: React.FC = () =>
  cannotSave ? (
    <p className="px-4 py-2.5 text-sm text-center bg-[#111915] text-white">
      This app’s browser can’t save videos.{' '}
      <a href={chromeLink()} className="font-bold underline">
        Open in Chrome
      </a>
    </p>
  ) : null;
