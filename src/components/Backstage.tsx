import React from 'react';
import { PlotPoint, Character, Template } from '../types';
import { Database, FileText, Users, Trash2 } from 'lucide-react';

interface BackstageProps {
  template: Template | null;
  plotPoints: PlotPoint[];
  characters: Character[];
}

export const Backstage: React.FC<BackstageProps> = ({ template, plotPoints, characters }) => {
  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-8 font-sans">
      <div className="max-w-6xl mx-auto">
        <header className="flex justify-between items-center mb-12 border-b border-zinc-800 pb-8">
          <div>
            <h1 className="text-4xl font-serif italic text-emerald-400">Backstage Management</h1>
            <p className="text-zinc-500 mt-2">Manage your visual novel template and data.</p>
          </div>
          <div className="flex gap-4">
            <div className="px-4 py-2 bg-zinc-900 rounded-lg border border-zinc-800 flex items-center gap-2">
              <Database size={16} className="text-emerald-500" />
              <span className="text-sm font-mono">Firestore Connected</span>
            </div>
          </div>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Template Info */}
          <section className="lg:col-span-1 space-y-6">
            <div className="bg-zinc-900 p-6 rounded-2xl border border-zinc-800 shadow-xl">
              <h2 className="text-xl font-medium mb-4 flex items-center gap-2">
                <FileText size={20} className="text-emerald-500" />
                Template Info
              </h2>
              {template ? (
                <div className="space-y-4">
                  <div>
                    <label className="text-xs uppercase tracking-widest text-zinc-500">Title</label>
                    <p className="text-lg">{template.title}</p>
                  </div>
                  <div>
                    <label className="text-xs uppercase tracking-widest text-zinc-500">Description</label>
                    <p className="text-sm text-zinc-400">{template.description}</p>
                  </div>
                  <div>
                    <label className="text-xs uppercase tracking-widest text-zinc-500">Created At</label>
                    <p className="text-xs font-mono text-zinc-500">{new Date(template.createdAt || '').toLocaleString()}</p>
                  </div>
                </div>
              ) : (
                <p className="text-zinc-500 italic">No template loaded.</p>
              )}
            </div>

            <div className="bg-zinc-900 p-6 rounded-2xl border border-zinc-800 shadow-xl">
              <h2 className="text-xl font-medium mb-4 flex items-center gap-2">
                <Users size={20} className="text-emerald-500" />
                Characters ({characters.length})
              </h2>
              <div className="space-y-3">
                {characters.map(char => (
                  <div key={char.id} className="flex items-center gap-3 p-2 bg-zinc-800/50 rounded-lg border border-zinc-700">
                    <img src={char.image} alt={char.name} className="w-8 h-8 rounded-full object-cover" referrerPolicy="no-referrer" />
                    <span className="text-sm">{char.name}</span>
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* Plot Points List */}
          <section className="lg:col-span-2">
            <div className="bg-zinc-900 rounded-2xl border border-zinc-800 shadow-xl overflow-hidden">
              <div className="p-6 border-b border-zinc-800 flex justify-between items-center">
                <h2 className="text-xl font-medium flex items-center gap-2">
                  <FileText size={20} className="text-emerald-500" />
                  Plot Timeline ({plotPoints.length} points)
                </h2>
              </div>
              <div className="max-h-[600px] overflow-y-auto">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-zinc-800/50 text-zinc-500 text-xs uppercase tracking-widest">
                    <tr>
                      <th className="p-4 font-medium">Order</th>
                      <th className="p-4 font-medium">Content</th>
                      <th className="p-4 font-medium">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800">
                    {plotPoints.map((point, idx) => (
                      <tr key={point.id} className="hover:bg-zinc-800/30 transition-colors group">
                        <td className="p-4 font-mono text-emerald-500">{idx + 1}</td>
                        <td className="p-4 text-sm text-zinc-300">{point.text}</td>
                        <td className="p-4">
                          <button type="button" className="text-zinc-600 hover:text-red-400 transition-colors">
                            <Trash2 size={16} />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
