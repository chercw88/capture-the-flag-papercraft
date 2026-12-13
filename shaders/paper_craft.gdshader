shader_type spatial;
render_mode cull_back, diffuse_burley, specular_schlick_ggx;

uniform vec4 base_color : source_color = vec4(0.95, 0.92, 0.86, 1.0);
uniform vec4 edge_paper_color : source_color = vec4(0.99, 0.97, 0.93, 1.0);
uniform sampler2D paper_albedo_tex : source_color, filter_linear_mipmap, repeat_enable;
uniform sampler2D paper_normal_tex : hint_normal, filter_linear_mipmap, repeat_enable;

uniform float grain_scale = 1.65;
uniform float grain_strength = 0.24;
uniform float normal_strength = 0.52;
uniform float roughness_val = 0.90;
uniform float metallic_val = 0.0;
uniform float paper_rim_strength = 0.24;

// Dynamic paintball hit-flash & enemy paint splatter accumulation!
uniform float hit_flash = 0.0;
uniform float paint_stain_amount = 0.0;
uniform vec4 paint_stain_color : source_color = vec4(0.18, 0.52, 0.96, 1.0);

varying vec3 v_world_pos;
varying vec3 v_world_nrm;

void vertex() {
	v_world_pos = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	v_world_nrm = normalize((MODEL_MATRIX * vec4(NORMAL, 0.0)).xyz);
}

void fragment() {
	// Consistent world-space triplanar-ish UV selection so paper fibers never stretch
	vec3 an = abs(v_world_nrm);
	vec2 p_uv = UV * grain_scale;
	if (an.y >= an.x && an.y >= an.z) {
		p_uv = v_world_pos.xz * 0.42 * grain_scale;
	} else if (an.x >= an.y && an.x >= an.z) {
		p_uv = v_world_pos.zy * 0.42 * grain_scale;
	} else {
		p_uv = v_world_pos.xy * 0.42 * grain_scale;
	}

	vec3 grain_tex = texture(paper_albedo_tex, p_uv).rgb;
	vec3 col = base_color.rgb * mix(vec3(1.0), grain_tex * 1.06, grain_strength);

	// Rich warm-sunlit vs cool-sky-shadow origami facet & crease tinting
	vec3 key_sun_dir = normalize(vec3(0.42, 0.78, 0.46));
	float sun_hemi = clamp(dot(v_world_nrm, key_sun_dir) * 0.5 + 0.5, 0.0, 1.0);
	float up_factor = clamp(v_world_nrm.y * 0.5 + 0.5, 0.0, 1.0);
	float shade_mix = mix(up_factor, sun_hemi, 0.55);
	vec3 cool_shadow_tint = vec3(0.75, 0.80, 0.89);
	vec3 warm_sun_tint = vec3(1.03, 1.01, 0.96);
	col *= mix(cool_shadow_tint, warm_sun_tint, shade_mix);

	// Signature die-cut white cardstock rim sheen at grazing angles (stronger on sunlit ridges)
	float ndotv = clamp(dot(normalize(NORMAL), normalize(VIEW)), 0.0, 1.0);
	float rim = pow(1.0 - ndotv, 2.9) * paper_rim_strength * mix(0.65, 1.15, shade_mix);
	col = mix(col, edge_paper_color.rgb, clamp(rim, 0.0, 0.32));

	// Localized glossy wet acrylic enemy paint speckles (flattens paper grain underneath for real wet sheen!)
	float rough = roughness_val;
	float spec = mix(0.30, 0.74, 1.0 - rough);
	vec3 paper_nrm = texture(paper_normal_tex, p_uv).rgb;
	float nrm_depth = normal_strength;

	if (paint_stain_amount > 0.01) {
		float s1 = sin(v_world_pos.x * 11.5 + v_world_pos.y * 13.2) * cos(v_world_pos.z * 12.1 - v_world_pos.y * 9.7);
		float s2 = sin(v_world_pos.x * 19.3 - v_world_pos.z * 17.8) * 0.35;
		float spots = clamp((s1 + s2) * 0.5 + 0.5, 0.0, 1.0);
		float thresh = 0.88 - paint_stain_amount * 0.28;
		float mask = smoothstep(thresh, thresh + 0.055, spots);
		float wet_rim = smoothstep(thresh, thresh + 0.025, spots) * (1.0 - smoothstep(thresh + 0.04, thresh + 0.085, spots));
		vec3 wet_col = paint_stain_color.rgb * (1.0 - wet_rim * 0.16);
		// Subtle wet specular catch on paint domes
		float wet_glint = pow(clamp(sun_hemi * (0.4 + 0.6 * ndotv), 0.0, 1.0), 4.0) * 0.16;
		wet_col += vec3(1.0, 0.98, 0.94) * wet_glint;
		col = mix(col, wet_col, mask * 0.88);
		rough = mix(rough, 0.10, mask * 0.92);
		spec = mix(spec, 0.88, mask * 0.90);
		paper_nrm = mix(paper_nrm, vec3(0.5, 0.5, 1.0), mask * 0.85);
		nrm_depth = mix(nrm_depth, normal_strength * 0.18, mask * 0.85);
	}

	// Tactile bright warm flash on fresh impact
	col = mix(col, vec3(1.0, 0.98, 0.92), clamp(hit_flash, 0.0, 0.85));

	ALBEDO = col;
	ROUGHNESS = rough;
	METALLIC = metallic_val;
	SPECULAR = spec;
	NORMAL_MAP = paper_nrm;
	NORMAL_MAP_DEPTH = nrm_depth;
	EMISSION = vec3(1.0, 0.96, 0.86) * hit_flash * 0.35;
}
