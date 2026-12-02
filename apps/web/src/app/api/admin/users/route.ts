

import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const serviceKey = process.env.SUPABASE_SECRET_KEY;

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
  let profileUpdated = false;
  let membershipUpdated = false;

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

    const body = await request.json();

    const membershipId = String(body.membership_id || '');
    const userId = String(body.user_id || '');
    const fullName = String(body.full_name || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const phone = String(body.phone || '').trim();
    const password = String(body.password || '');
    const institutionId = String(body.institution_id || '');
    const role = String(body.role || '');
    const status = String(body.status || '');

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

    if (password && password.length < 8) {
      return NextResponse.json(
        { error: 'La nueva contraseña debe tener al menos 8 caracteres.' },
        { status: 400 }
      );
    }

    adminClient = createClient(supabaseUrl, serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });

    // Verificar que la institución exista.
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

    // Comprobar que la membresía corresponda al usuario.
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

    // Comprobar que el usuario tenga una sola institución.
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
          error:
            'El usuario tiene varias membresías o una asignación inconsistente. Debe revisarse antes de editarlo.',
        },
        { status: 409 }
      );
    }

    // Obtener el perfil anterior para poder restaurarlo si falla la operación.
    const { data: profile, error: profileReadError } =
      await adminClient
        .from('user_profiles')
        .select('user_id,full_name,phone')
        .eq('user_id', userId)
        .maybeSingle();

    if (profileReadError) throw profileReadError;

    oldProfile = profile;

    // Verificar que la cuenta de Auth exista.
    const { data: targetAuth, error: targetAuthError } =
      await adminClient.auth.admin.getUserById(userId);

    if (targetAuthError || !targetAuth.user) {
      throw new Error('No se encontró la cuenta de autenticación.');
    }

    // Actualizar el perfil.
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

    // Reemplazar la institución, el rol y el estado de la membresía.
    const { data: updatedMembership, error: updateMembershipError } =
      await adminClient
        .from('memberships')
        .update({
          institution_id: institutionId,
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

    // Conservar otros datos existentes del usuario.
    const metadata = {
      ...targetAuth.user.user_metadata,
      full_name: fullName,
      phone: phone || null,
    };

    const authChanges: {
      email: string;
      user_metadata: Record<string, unknown>;
      password?: string;
    } = {
      email,
      user_metadata: metadata,
    };

    if (password) {
      authChanges.password = password;
    }

    // Actualizar correo y, si se indicó, contraseña.
    const { error: authUpdateError } =
      await adminClient.auth.admin.updateUserById(
        userId,
        authChanges
      );

    if (authUpdateError) throw authUpdateError;

    return NextResponse.json({
      success: true,
      message: 'Usuario actualizado correctamente.',
    });

  } catch (error) {
    console.error('Error editando usuario:', error);

    // Restaurar la membresía si la actualización de Auth falla.
    if (adminClient && membershipUpdated && oldMembership) {
      await adminClient
        .from('memberships')
        .update({
          institution_id: oldMembership.institution_id,
          role: oldMembership.role,
          status: oldMembership.status,
        })
        .eq('id', oldMembership.id);
    }

        // Restaurar el perfil anterior.
      if (adminClient && profileUpdated) {
        if (oldProfile) {
          await adminClient
            .from('user_profiles')
            .update({
              full_name: oldProfile.full_name,
              phone: oldProfile.phone,
            })
            .eq('user_id', userId);
        } else {
          await adminClient
            .from('user_profiles')
            .delete()
            .eq('user_id', userId);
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
