import type { Tool } from './types';
import type { JSONSchema, JSONSchemaType } from './json-schema';

export interface ValidationResult {
  valid: boolean;
  error?: string;
  errors?: ValidationError[];
}

export interface ValidationError {
  path: string;
  message: string;
  value?: unknown;
}

export function validateToolParams(
  tool: Tool,
  params: Record<string, unknown>
): ValidationResult {
  const schema = tool.parameters;
  const errors: ValidationError[] = [];
  
  // Validate against schema
  const result = validateSchema(params, schema, '');
  
  if (!result.valid) {
    return {
      valid: false,
      error: result.errors?.map(e => `${e.path}: ${e.message}`).join('; '),
      errors: result.errors,
    };
  }
  
  // Check required fields
  if (tool.required) {
    for (const field of tool.required) {
      if (!(field in params)) {
        errors.push({
          path: field,
          message: 'Required field is missing',
        });
      }
    }
  }
  
  if (errors.length > 0) {
    return {
      valid: false,
      error: errors.map(e => `${e.path}: ${e.message}`).join('; '),
      errors,
    };
  }
  
  return { valid: true };
}

export function validateSchema(
  value: unknown,
  schema: JSONSchema,
  path: string
): ValidationResult {
  const errors: ValidationError[] = [];
  
  // Handle null
  if (value === null) {
    const types = Array.isArray(schema.type) ? schema.type : [schema.type];
    if (!types.includes('null')) {
      errors.push({ path, message: 'Value cannot be null' });
    }
    return { valid: errors.length === 0, errors };
  }
  
  // Determine actual type
  const actualType = getSchemaType(value);
  const expectedTypes = Array.isArray(schema.type) ? schema.type : [schema.type];
  
  // Check type
  if (!expectedTypes.includes(actualType)) {
    errors.push({
      path,
      message: `Expected ${expectedTypes.join(' or ')}, got ${actualType}`,
      value,
    });
    return { valid: false, errors };
  }
  
  // Type-specific validation
  switch (actualType) {
    case 'string':
      errors.push(...validateString(value as string, schema, path));
      break;
    case 'number':
    case 'integer':
      errors.push(...validateNumber(value as number, schema, path));
      break;
    case 'array':
      errors.push(...validateArray(value as unknown[], schema, path));
      break;
    case 'object':
      errors.push(...validateObject(value as Record<string, unknown>, schema, path));
      break;
  }
  
  // Check enum
  if (schema.enum && !schema.enum.includes(value as string)) {
    errors.push({
      path,
      message: `Value must be one of: ${schema.enum.join(', ')}`,
      value,
    });
  }
  
  return { valid: errors.length === 0, errors };
}

function validateString(
  value: string,
  schema: JSONSchema,
  path: string
): ValidationError[] {
  const errors: ValidationError[] = [];
  
  if (schema.minLength !== undefined && value.length < schema.minLength) {
    errors.push({
      path,
      message: `String must be at least ${schema.minLength} characters`,
      value,
    });
  }
  
  if (schema.maxLength !== undefined && value.length > schema.maxLength) {
    errors.push({
      path,
      message: `String must be at most ${schema.maxLength} characters`,
      value,
    });
  }
  
  if (schema.pattern) {
    const regex = new RegExp(schema.pattern);
    if (!regex.test(value)) {
      errors.push({
        path,
        message: `String does not match pattern: ${schema.pattern}`,
        value,
      });
    }
  }
  
  if (schema.format) {
    const formatError = validateFormat(value, schema.format, path);
    if (formatError) errors.push(formatError);
  }
  
  return errors;
}

function validateNumber(
  value: number,
  schema: JSONSchema,
  path: string
): ValidationError[] {
  const errors: ValidationError[] = [];
  
  if (schema.minimum !== undefined && value < schema.minimum) {
    errors.push({
      path,
      message: `Value must be >= ${schema.minimum}`,
      value,
    });
  }
  
  if (schema.maximum !== undefined && value > schema.maximum) {
    errors.push({
      path,
      message: `Value must be <= ${schema.maximum}`,
      value,
    });
  }
  
  if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) {
    errors.push({
      path,
      message: `Value must be > ${schema.exclusiveMinimum}`,
      value,
    });
  }
  
  if (schema.exclusiveMaximum !== undefined && value >= schema.exclusiveMaximum) {
    errors.push({
      path,
      message: `Value must be < ${schema.exclusiveMaximum}`,
      value,
    });
  }
  
  if (schema.multipleOf !== undefined && value % schema.multipleOf !== 0) {
    errors.push({
      path,
      message: `Value must be a multiple of ${schema.multipleOf}`,
      value,
    });
  }
  
  return errors;
}

function validateArray(
  value: unknown[],
  schema: JSONSchema,
  path: string
): ValidationError[] {
  const errors: ValidationError[] = [];
  
  if (schema.minItems !== undefined && value.length < schema.minItems) {
    errors.push({
      path,
      message: `Array must have at least ${schema.minItems} items`,
    });
  }
  
  if (schema.maxItems !== undefined && value.length > schema.maxItems) {
    errors.push({
      path,
      message: `Array must have at most ${schema.maxItems} items`,
    });
  }
  
  if (schema.uniqueItems && new Set(value).size !== value.length) {
    errors.push({
      path,
      message: 'Array items must be unique',
    });
  }
  
  if (schema.items) {
    value.forEach((item, index) => {
      const result = validateSchema(item, schema.items!, `${path}[${index}]`);
      if (result.errors) {
        errors.push(...result.errors);
      }
    });
  }
  
  return errors;
}

function validateObject(
  value: Record<string, unknown>,
  schema: JSONSchema,
  path: string
): ValidationError[] {
  const errors: ValidationError[] = [];
  
  if (schema.properties) {
    for (const [key, propSchema] of Object.entries(schema.properties)) {
      if (key in value) {
        const result = validateSchema(value[key], propSchema, path ? `${path}.${key}` : key);
        if (result.errors) {
          errors.push(...result.errors);
        }
      }
    }
  }
  
  if (schema.required) {
    for (const key of schema.required) {
      if (!(key in value)) {
        errors.push({
          path: path ? `${path}.${key}` : key,
          message: 'Required property is missing',
        });
      }
    }
  }
  
  if (schema.minProperties !== undefined && Object.keys(value).length < schema.minProperties) {
    errors.push({
      path,
      message: `Object must have at least ${schema.minProperties} properties`,
    });
  }
  
  if (schema.maxProperties !== undefined && Object.keys(value).length > schema.maxProperties) {
    errors.push({
      path,
      message: `Object must have at most ${schema.maxProperties} properties`,
    });
  }
  
  if (schema.additionalProperties === false) {
    const definedProps = new Set(Object.keys(schema.properties || {}));
    for (const key of Object.keys(value)) {
      if (!definedProps.has(key)) {
        errors.push({
          path: path ? `${path}.${key}` : key,
          message: 'Additional property not allowed',
        });
      }
    }
  }
  
  return errors;
}

function validateFormat(value: string, format: string, path: string): ValidationError | null {
  switch (format) {
    case 'date':
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        return { path, message: 'Invalid date format (YYYY-MM-DD)' };
      }
      break;
    case 'date-time':
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/.test(value)) {
        return { path, message: 'Invalid datetime format' };
      }
      break;
    case 'email':
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        return { path, message: 'Invalid email format' };
      }
      break;
    case 'uri':
    case 'url':
      try {
        new URL(value);
      } catch {
        return { path, message: 'Invalid URL format' };
      }
      break;
    case 'uuid':
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) {
        return { path, message: 'Invalid UUID format' };
      }
      break;
  }
  return null;
}

function getSchemaType(value: unknown): JSONSchemaType {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'number') {
    return Number.isInteger(value) ? 'integer' : 'number';
  }
  return typeof value as JSONSchemaType;
}

export function coerceValue(
  value: unknown,
  schema: JSONSchema
): unknown {
  const type = Array.isArray(schema.type) ? schema.type[0] : schema.type;
  
  switch (type) {
    case 'string':
      if (typeof value !== 'string') {
        return String(value);
      }
      break;
    case 'number':
      if (typeof value === 'string') {
        const num = parseFloat(value);
        if (!isNaN(num)) return num;
      }
      if (typeof value === 'number') return value;
      break;
    case 'integer':
      if (typeof value === 'string') {
        const num = parseInt(value, 10);
        if (!isNaN(num)) return num;
      }
      if (typeof value === 'number') return Math.round(value);
      break;
    case 'boolean':
      if (typeof value === 'string') {
        if (value.toLowerCase() === 'true') return true;
        if (value.toLowerCase() === 'false') return false;
      }
      return Boolean(value);
  }
  
  return value;
}
