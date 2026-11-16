import React from 'react';

/**
 * Sovereign Visual Page Craft Engine (Itacaré TCG Edition)
 * Extraído da arquitetura do Puck (zero dependências externas).
 * Permite renderização declarativa de vitrines, banners e blocos promocionais.
 */

export interface ComponentData<Props = Record<string, any>> {
  type: string;
  props: Props & { id: string };
}

export interface PageData {
  root?: {
    props?: Record<string, any>;
  };
  content: ComponentData[];
  zones?: Record<string, ComponentData[]>;
}

export interface ComponentConfig<Props = any> {
  render: (props: Props & { renderZone?: (zoneName: string) => React.ReactNode }) => React.ReactNode;
}

export interface BuilderConfig {
  components: Record<string, ComponentConfig>;
  root?: {
    render?: (props: any & { children: React.ReactNode }) => React.ReactNode;
  };
}

export function isPlainObject(val: unknown): val is Record<string, any> {
  if (typeof val !== 'object' || val === null) return false;
  const proto = Object.getPrototypeOf(val);
  return proto === Object.prototype || proto === null;
}

/**
 * Merge seguro de propriedades com blindagem contra Prototype Pollution.
 */
export function safeMergeProps<T extends Record<string, any>>(target: T, source: Record<string, any>): T {
  const output = { ...(target || {}) } as T;
  if (!isPlainObject(source)) return output;

  for (const key of Object.keys(source)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      continue;
    }
    const val = source[key];
    if (isPlainObject(val)) {
      (output as any)[key] = safeMergeProps(
        isPlainObject((output as any)[key]) ? (output as any)[key] : {},
        val
      );
    } else {
      (output as any)[key] = val;
    }
  }
  return output;
}

/**
 * Higienização anti-XSS para conteúdos HTML injetáveis.
 */
export function sanitizeInlineHtml(str: string): string {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '')
    .replace(/\bon\w+\s*=\s*(["'])?[^"'>]+(\1)?/gi, '')
    .replace(/javascript\s*:/gi, 'blocked:')
    .replace(/data\s*:\s*text\/html/gi, 'blocked:');
}

/**
 * Validador de integridade e permissões de PageData.
 */
export function validatePagePayload(
  payload: PageData,
  allowedComponentTypes?: Set<string> | string[]
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!payload || typeof payload !== 'object') {
    return { valid: false, errors: ['Payload inválido: deve ser um objeto JSON'] };
  }

  const allowed = allowedComponentTypes
    ? allowedComponentTypes instanceof Set
      ? allowedComponentTypes
      : new Set(allowedComponentTypes)
    : null;

  if (!Array.isArray(payload.content)) {
    errors.push('Campo "content" obrigatório e deve ser um Array');
  } else {
    for (let i = 0; i < payload.content.length; i++) {
      const item = payload.content[i];
      if (!item || typeof item !== 'object') {
        errors.push(`Item content[${i}] inválido`);
        continue;
      }
      if (!item.type || (allowed && !allowed.has(item.type))) {
        errors.push(`Componente "${item.type}" em content[${i}] não autorizado`);
      }
      if (!item.props || typeof item.props.id !== 'string') {
        errors.push(`Componente content[${i}] ("${item.type}") sem props.id obrigatório`);
      }
    }
  }

  if (payload.zones && typeof payload.zones === 'object') {
    for (const [zoneKey, items] of Object.entries(payload.zones)) {
      if (!Array.isArray(items)) {
        errors.push(`Zona "${zoneKey}" deve ser um Array`);
        continue;
      }
      for (let j = 0; j < items.length; j++) {
        const item = items[j];
        if (!item || typeof item !== 'object') {
          errors.push(`Item da zona "${zoneKey}"[${j}] inválido`);
          continue;
        }
        if (!item.type || (allowed && !allowed.has(item.type))) {
          errors.push(`Componente "${item.type}" na zona "${zoneKey}" não autorizado`);
        }
        if (!item.props || typeof item.props.id !== 'string') {
          errors.push(`Componente na zona "${zoneKey}"[${j}] sem props.id obrigatório`);
        }
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}

/**
 * Renderizador soberano zero-runtime para vitrines e blocos visuais.
 */
export function SovereignRender({
  data,
  config,
}: {
  data: PageData;
  config: BuilderConfig;
}) {
  const renderZoneItems = (items: ComponentData[]): React.ReactNode => {
    return items.map((item) => {
      const compConfig = config.components[item.type];
      if (!compConfig) {
        console.warn(`[visualCraft] Componente desconhecido: "${item.type}"`);
        return null;
      }

      const renderZone = (zoneName: string) => {
        const zoneKey = `${item.props.id}:${zoneName}`;
        const zoneItems = data.zones?.[zoneKey] || [];
        return renderZoneItems(zoneItems);
      };

      return (
        <React.Fragment key={item.props.id}>
          {compConfig.render({
            ...item.props,
            renderZone,
          })}
        </React.Fragment>
      );
    });
  };

  const rootContent = renderZoneItems(data.content || []);

  if (config.root?.render) {
    return <>{config.root.render({ ...data.root?.props, children: rootContent })}</>;
  }

  return <>{rootContent}</>;
}
