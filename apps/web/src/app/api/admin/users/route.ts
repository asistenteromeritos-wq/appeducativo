

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const serviceKey = process.env.SUPABASE_SECRET_KEY;


export async function POST(request: Request) {
  let adminClient: any = null;
  let createdUserId: string | null = null;

  try {
    // 1. Validar sesión.
    const authorization = request.headers.get('Authorization');

    if (!authorization?.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'No autorizado.' },
        { status: 401 }
      );
    }

    if (!supabaseUrl || !anonKey || !serviceKey) {
      return NextResponse.json(
        { error: 'Configuración del servidor incompleta.' },
        { status: 500 }
      );
    }

    const token = authorization.replace('Bearer ', '');

    const userClient = createClient(supabaseUrl, anonKey, {
      global: {
        headers: { Authorization: `Bearer ${token}` },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: authData, error: authError } =
      await userClient.auth.getUser(token);

    if (authError || !authData.user) {
      return NextResponse.json(
        { error: 'Sesión inválida.' },
        { status: 401 }
      );
    }

    // 2. Verificar que quien crea sea superadministrador.
    const { data: isAdmin, error: adminError } =
      await userClient.rpc('is_platform_admin');

    if (adminError || !isAdmin) {
      return NextResponse.json(
        { error: 'No tienes permisos de superadministrador.' },
        { status: 403 }
      );
    }

    // 3. Obtener y validar los datos.
    const body = await request.json();

    const fullName = String(body.full_name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');
    const institutionId = String(body.institution_id || '');
    const role = String(body.role || '');

    const validRoles = [
      'administration',
      'teacher',
      'guardian',
    ];

    if (
      !fullName ||
      !email ||
      !password ||
      !institutionId ||
      !validRoles.includes(role)
    ) {
      return NextResponse.json(
        { error: 'Verifica los campos obligatorios.' },
        { status: 400 }
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: 'El correo electrónico no es válido.' },
        { status: 400 }
      );
    }

    if (password.length < 8) {
      return NextResponse.json(
        { error: 'La contraseña debe tener al menos 8 caracteres.' },
        { status: 400 }
      );
    }

    // 4. Crear cliente administrativo.
    adminClient = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // 5. Comprobar que la institución exista.
    const { data: institution, error: institutionError } =
      await adminClient
        .from('institutions')
        .select('id')
        .eq('id', institutionId)
        .maybeSingle();

    if (institutionError) throw institutionError;

    if (!institution) {
      return NextResponse.json(
        { error: 'La institución seleccionada no existe.' },
        { status: 400 }
      );
    }

    // 6. Crear cuenta en Supabase Auth.
    const { data: authResult, error: createAuthError } =
      await adminClient.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        user_metadata: {
          full_name: fullName,
          phone: phone || null,
        },
      });

    if (createAuthError) {
      if (
        createAuthError.message.toLowerCase().includes('already')
      ) {
        return NextResponse.json(
          { error: 'Ya existe una cuenta registrada con ese correo.' },
          { status: 409 }
        );
      }

      throw createAuthError;
    }

    if (!authResult.user) {
      throw new Error('No se pudo crear la cuenta de autenticación.');
    }

    createdUserId = authResult.user.id;

    // 7. Crear perfil del usuario.
    const { error: profileError } = await adminClient
      .from('user_profiles')
      .upsert(
        {
          user_id: createdUserId,
          full_name: fullName,
          phone: phone || null,
        },
        { onConflict: 'user_id' }
      );

    if (profileError) throw profileError;

    // 8. Crear su única membresía institucional.
    const { error: membershipError } = await adminClient
      .from('memberships')
      .insert({
        user_id: createdUserId,
        institution_id: institutionId,
        role,
        status: 'active',
      });

    if (membershipError) throw membershipError;

    return NextResponse.json(
      {
        success: true,
        message: 'Usuario creado correctamente.',
        user_id: createdUserId,
      },
      { status: 201 }
    );

  } catch (error) {
    console.error('Error creando usuario:', error);

    // 9. Compensar la creación si falló algún paso posterior.
    if (adminClient && createdUserId) {
      await adminClient
        .from('memberships')
        .delete()
        .eq('user_id', createdUserId);

      await adminClient
        .from('user_profiles')
        .delete()
        .eq('user_id', createdUserId);

      const { error: deleteAuthError } =
        await adminClient.auth.admin.deleteUser(createdUserId);

      if (deleteAuthError) {
        console.error(
          'No se pudo eliminar la cuenta creada durante la compensación:',
          deleteAuthError
        );
      }
    }

    const errorCode =
      typeof error === 'object' && error !== null && 'code' in error
        ? String(error.code)
        : '';

    if (errorCode === '23505') {
      return NextResponse.json(
        {
          error: 'Este usuario ya tiene una membresía institucional registrada.',
        },
        { status: 409 }
      );
    }

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'No se pudo crear el usuario.',
      },
      { status: 500 }
    );
  }
}


export async function PATCH(request: Request) {
  let adminClient: any = null;

  let oldMembership: {
    id: string;
    user_id: string;
    institution_id: string;
    role: string;
    status: string;
  } | null = null;

  let oldProfile: {
    user_id: string;
    full_name: string | null;
    phone: string | null;
  } | null = null;

  let oldAuth: {
    email: string;
    user_metadata: Record<string, unknown>;
  } | null = null;

  let profileUpdated = false;
  let membershipUpdated = false;
  let authUpdated = false;
  let isInstitutionTransfer = false;

  try {
    // 1. Validar sesión.
    const authorization = request.headers.get('Authorization');

    if (!authorization?.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'No autorizado.' },
        { status: 401 }
      );
    }

    if (!supabaseUrl || !anonKey || !serviceKey) {
      return NextResponse.json(
        { error: 'Configuración del servidor incompleta.' },
        { status: 500 }
      );
    }

    const token = authorization.replace('Bearer ', '');

    const userClient = createClient(supabaseUrl, anonKey, {
      global: {
        headers: { Authorization: `Bearer ${token}` },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: authData, error: authError } =
      await userClient.auth.getUser(token);

    if (authError || !authData.user) {
      return NextResponse.json(
        { error: 'Sesión inválida.' },
        { status: 401 }
      );
    }

    // 2. Verificar superadministrador.
    const { data: isAdmin, error: adminError } =
      await userClient.rpc('is_platform_admin');

    if (adminError || !isAdmin) {
      return NextResponse.json(
        { error: 'No tienes permisos de superadministrador.' },
        { status: 403 }
      );
    }

    // 3. Leer y validar información.
    const body = await request.json();

    const membershipId = String(body.membership_id || '').trim();
    const userId = String(body.user_id || '').trim();
    const fullName = String(body.full_name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');
    const institutionId = String(body.institution_id || '').trim();
    const role = String(body.role || '').trim();
    const status = String(body.status || '').trim();
    const transferReason = String(body.transfer_reason || '').trim();

    const validRoles = [
      'administration',
      'teacher',
      'guardian',
    ];

    const validStatuses = [
      'active',
      'invited',
      'suspended',
    ];

    if (
      !membershipId ||
      !userId ||
      !fullName ||
      !email ||
      !institutionId ||
      !validRoles.includes(role) ||
      !validStatuses.includes(status)
    ) {
      return NextResponse.json(
        { error: 'Verifica los campos obligatorios.' },
        { status: 400 }
      );
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: 'El correo electrónico no es válido.' },
        { status: 400 }
      );
    }

    if (password && password.length < 8) {
      return NextResponse.json(
        { error: 'La nueva contraseña debe tener al menos 8 caracteres.' },
        { status: 400 }
      );
    }

    // 4. Crear cliente administrativo.
    adminClient = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // 5. Comprobar la institución.
    const { data: institution, error: institutionError } =
      await adminClient
        .from('institutions')
        .select('id')
        .eq('id', institutionId)
        .maybeSingle();

    if (institutionError) throw institutionError;

    if (!institution) {
      return NextResponse.json(
        { error: 'La institución seleccionada no existe.' },
        { status: 400 }
      );
    }

    // 6. Obtener la membresía actual.
    const { data: membership, error: membershipError } =
      await adminClient
        .from('memberships')
        .select('id,user_id,institution_id,role,status')
        .eq('id', membershipId)
        .eq('user_id', userId)
        .maybeSingle();

    if (membershipError) throw membershipError;

    if (!membership) {
      return NextResponse.json(
        { error: 'No se encontró la membresía del usuario.' },
        { status: 404 }
      );
    }

    oldMembership = membership;

    // 7. Identificar si se trata de un traslado.
    isInstitutionTransfer =
      institutionId !== membership.institution_id;

    if (isInstitutionTransfer) {
      if (
        transferReason.length < 10 ||
        transferReason.length > 1000
      ) {
        return NextResponse.json(
          {
            error: 'El motivo del traslado debe tener entre 10 y 1000 caracteres.',
          },
          { status: 400 }
        );
      }

      if (password) {
        return NextResponse.json(
          {
            error: 'Cambia la contraseña en una operación separada del traslado.',
          },
          { status: 400 }
        );
      }
    }

    // 8. Comprobar que exista una sola membresía.
    const { data: userMemberships, error: userMembershipError } =
      await adminClient
        .from('memberships')
        .select('id')
        .eq('user_id', userId);

    if (userMembershipError) throw userMembershipError;

    if (
      !userMemberships ||
      userMemberships.length !== 1 ||
      userMemberships[0].id !== membershipId
    ) {
      return NextResponse.json(
        {
          error: 'El usuario tiene varias membresías o una asignación inconsistente. Debe revisarse antes de editarlo.',
        },
        { status: 409 }
      );
    }

    // 9. Guardar el perfil anterior.
    const { data: profile, error: profileReadError } =
      await adminClient
        .from('user_profiles')
        .select('user_id,full_name,phone')
        .eq('user_id', userId)
        .maybeSingle();

    if (profileReadError) throw profileReadError;

    oldProfile = profile;

    // 10. Obtener la cuenta anterior de Auth.
    const { data: targetAuth, error: targetAuthError } =
      await adminClient.auth.admin.getUserById(userId);

    if (targetAuthError || !targetAuth.user) {
      throw new Error('No se encontró la cuenta de autenticación.');
    }

    oldAuth = {
      email: targetAuth.user.email || '',
      user_metadata: targetAuth.user.user_metadata || {},
    };

    // 11. Actualizar perfil.
    const { error: profileUpdateError } = await adminClient
      .from('user_profiles')
      .upsert(
        {
          user_id: userId,
          full_name: fullName,
          phone: phone || null,
        },
        { onConflict: 'user_id' }
      );

    if (profileUpdateError) throw profileUpdateError;

    profileUpdated = true;

    // 12. Preparar datos de Auth.
    const metadata = {
      ...(targetAuth.user.user_metadata || {}),
      full_name: fullName,
      phone: phone || null,
    };

    const authChanges = {
      email,
      user_metadata: metadata,
      ...(
        password && !isInstitutionTransfer
          ? { password }
          : {}
      ),
    };

    if (isInstitutionTransfer) {
      // 13A. Traslado: actualizar Auth sin cambiar contraseña.
      const { error: authUpdateError } =
        await adminClient.auth.admin.updateUserById(
          userId,
          authChanges
        );

      if (authUpdateError) throw authUpdateError;

      authUpdated = true;

      // 14A. Ejecutar traslado mediante RPC.
      // La función SQL actualiza la membresía y registra el historial.
      const { error: transferError } = await userClient.rpc(
        'transfer_user_institution',
        {
          p_user_id: userId,
          p_new_institution_id: institutionId,
          p_new_role: role,
          p_new_status: status,
          p_reason: transferReason,
        }
      );

      if (transferError) throw transferError;

    } else {
      // 13B. Edición normal: actualizar solo rol y estado.
      const { data: updatedMembership, error: updateMembershipError } =
        await adminClient
          .from('memberships')
          .update({
            role,
            status,
          })
          .eq('id', membershipId)
          .eq('user_id', userId)
          .select('id')
          .maybeSingle();

      if (updateMembershipError) throw updateMembershipError;

      if (!updatedMembership) {
        throw new Error('No se pudo actualizar la membresía.');
      }

      membershipUpdated = true;

      // 14B. Actualizar Auth al final.
      // Así, si falla Auth, podemos restaurar la membresía.
      const { error: authUpdateError } =
        await adminClient.auth.admin.updateUserById(
          userId,
          authChanges
        );

      if (authUpdateError) throw authUpdateError;

      authUpdated = true;
    }

    return NextResponse.json({
      success: true,
      message: isInstitutionTransfer
        ? 'Usuario trasladado correctamente y operación registrada.'
        : 'Usuario actualizado correctamente.',
    });

  } catch (error) {
    console.error('Error editando usuario:', error);

    // 15. Restaurar membresía si falló una edición normal.
    if (adminClient && membershipUpdated && oldMembership) {
      const { error: membershipRollbackError } =
        await adminClient
          .from('memberships')
          .update({
            institution_id: oldMembership.institution_id,
            role: oldMembership.role,
            status: oldMembership.status,
          })
          .eq('id', oldMembership.id);

      if (membershipRollbackError) {
        console.error(
          'Error restaurando membresía:',
          membershipRollbackError
        );
      }
    }

    // 16. Restaurar Auth si había sido actualizado.
    if (adminClient && authUpdated && oldAuth && oldMembership) {
      const { error: authRollbackError } =
        await adminClient.auth.admin.updateUserById(
          oldMembership.user_id,
          {
            email: oldAuth.email,
            user_metadata: oldAuth.user_metadata,
          }
        );

      if (authRollbackError) {
        console.error(
          'Error restaurando Auth:',
          authRollbackError
        );
      }
    }

    // 17. Restaurar perfil anterior.
    if (adminClient && profileUpdated && oldMembership) {
      if (oldProfile) {
        const { error: profileRollbackError } =
          await adminClient
            .from('user_profiles')
            .update({
              full_name: oldProfile.full_name,
              phone: oldProfile.phone,
            })
            .eq('user_id', oldProfile.user_id);

        if (profileRollbackError) {
          console.error(
            'Error restaurando perfil:',
            profileRollbackError
          );
        }
      } else {
        const { error: profileRollbackError } =
          await adminClient
            .from('user_profiles')
            .delete()
            .eq('user_id', oldMembership.user_id);

        if (profileRollbackError) {
          console.error(
            'Error eliminando perfil creado durante la compensación:',
            profileRollbackError
          );
        }
      }
    }

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : 'No se pudo actualizar el usuario.',
      },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  try {
    const authorization = request.headers.get('Authorization');

    if (!authorization?.startsWith('Bearer ')) {
      return NextResponse.json(
        { error: 'No autorizado.' },
        { status: 401 }
      );
    }

    if (!supabaseUrl || !anonKey || !serviceKey) {
      return NextResponse.json(
        { error: 'Configuración del servidor incompleta.' },
        { status: 500 }
      );
    }

    const token = authorization.replace('Bearer ', '');

    const userClient = createClient(supabaseUrl, anonKey, {
      global: {
        headers: { Authorization: `Bearer ${token}` },
      },
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const { data: authData, error: authError } =
      await userClient.auth.getUser(token);

    if (authError || !authData.user) {
      return NextResponse.json(
        { error: 'Sesión inválida.' },
        { status: 401 }
      );
    }

    const { data: isAdmin, error: adminError } =
      await userClient.rpc('is_platform_admin');

    if (adminError || !isAdmin) {
      return NextResponse.json(
        { error: 'No tienes permisos de superadministrador.' },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const userIds = [
      ...new Set(
        (searchParams.get('user_ids') || '')
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean)
      ),
    ];

    if (userIds.length > 100) {
      return NextResponse.json(
        { error: 'Solicita como máximo 100 usuarios por consulta.' },
        { status: 400 }
      );
    }

    const adminClient = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    const results = await Promise.all(
      userIds.map(async (userId) => {
        const { data, error } =
          await adminClient.auth.admin.getUserById(userId);

        if (error) {
          return { user_id: userId, email: '' };
        }

        return {
          user_id: userId,
          email: data.user?.email || '',
        };
      })
    );

    return NextResponse.json({ users: results });
  } catch (error) {
    console.error('Error consultando correos:', error);

    return NextResponse.json(
      { error: 'No se pudieron consultar los correos electrónicos.' },
      { status: 500 }
    );
  }
}
