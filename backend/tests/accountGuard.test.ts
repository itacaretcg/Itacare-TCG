import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateRegistrationEmail, validateRegistrationPhone, AccountGuardError } from '../src/accountGuard.js';

describe('AccountGuard Security (Itacaré TCG)', () => {
  it('deve aprovar domínios legítimos e reais (gmail.com, hotmail.com)', async () => {
    await assert.doesNotReject(async () => {
      await validateRegistrationEmail('teste.jogador@gmail.com');
    });
  });

  it('deve rejeitar e-mails temporários/descartáveis', async () => {
    await assert.rejects(
      async () => {
        await validateRegistrationEmail('fake@10minutemail.com');
      },
      (err: any) => {
        assert(err instanceof AccountGuardError);
        assert(err.message.includes('descartáveis'));
        return true;
      }
    );

    await assert.rejects(
      async () => {
        await validateRegistrationEmail('hacker@jbsze.com');
      },
      (err: any) => {
        assert(err instanceof AccountGuardError);
        return true;
      }
    );
  });

  it('deve rejeitar domínios comprovadamente inexistentes (sem MX)', async () => {
    await assert.rejects(
      async () => {
        await validateRegistrationEmail('fake@dominio-inexistente-12345-xyz.com.br');
      },
      (err: any) => {
        assert(err instanceof AccountGuardError);
        assert(err.message.includes('não existe') || err.message.includes('não possui servidores'));
        return true;
      }
    );
  });

  it('deve validar e formatar telefones celulares brasileiros válidos', () => {
    const clean = validateRegistrationPhone('(73) 99123-4567');
    assert.equal(clean, '73991234567');
  });

  it('deve rejeitar sequências inválidas ou manequins (00000000000)', () => {
    assert.throws(
      () => validateRegistrationPhone('00000000000'),
      (err: any) => err instanceof AccountGuardError
    );
    assert.throws(
      () => validateRegistrationPhone('11111111111'),
      (err: any) => err instanceof AccountGuardError
    );
  });

  it('deve rejeitar DDDs inexistentes no Brasil', () => {
    assert.throws(
      () => validateRegistrationPhone('01991234567'),
      (err: any) => err instanceof AccountGuardError && err.message.includes('DDD')
    );
  });
});
