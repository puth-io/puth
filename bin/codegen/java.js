import path, {join} from "node:path";
import fs from "node:fs";
import {classes, isPrimitive, NAME_TRANSLATION, normalizeTypeName, resolveAliasName} from "../codegen-clients.js";

const OUT_BASE = path.join(import.meta.dirname, '../../workspaces/clients/java/client/src/main/java/io/puth/client/remote');

const NS_INTERNAL = 'io.puth.client.remote';
const NS_EXTERNAL = 'io.puth.client.remote.external';

// What the methods without a declared return type return. An element is a RemoteObject.
const UNDECLARED = {
    Browser: {
        waitUntil: 'this',
        waitUntilAttribute: 'this',
        isPage: 'boolean',
        resolveSelectOptions: 'string[]',
        resolveForTyping: 'RemoteObject',
        resolveForChecking: 'RemoteObject',
        resolveForRadioSelection: 'RemoteObject',
        resolveForSelection: 'RemoteObject',
        resolveForField: 'RemoteObject',
    },
};

// Where the server declares less than it returns. `attribute` reads a property, which can be a boolean or missing.
const RETURNS = {
    Browser: {
        attribute: 'any',
    },
};

// A scalar parameter that may be null.
const BOXED = {string: 'String', int: 'Integer', boolean: 'Boolean'};

export function generate() {
    classes.forEach(cls => generateClass(cls));
}

export function generateClass(cls) {
    const ns = cls.isExternal ? NS_EXTERNAL : NS_INTERNAL;
    const oppositeNs = cls.isExternal ? NS_INTERNAL : NS_EXTERNAL;
    
    // Build a set of cross‑namespace import lines
    let uses = new Set();
    // Iterate regardless of Map or Array structure
    /*const iter = cls.methods instanceof Map ? cls.methods.values() : cls.methods;
    for (const m of iter) {
        for (const t of m.returns) {
            const base = normalizeTypeName(resolveAliasName(t));
            const target = classes.find(c => c.name === base);
            if (target && base !== cls.name) {
                const otherNs = target.isExternal ? NS_EXTERNAL : NS_INTERNAL;
                if (otherNs !== ns) {
                    uses.add(`${otherNs}\\${base}`);
                }
            }
        }
    }*/
    uses = Array.from(uses);
    
    const methodsArray = cls.methods instanceof Map ? Array.from(cls.methods.values()) : cls.methods;
    console.log(cls.name, methodsArray);
    
    const content = [
        `package ${ns};`,
        '',
        'import io.puth.client.RemoteObject;',
        'import java.util.Map;',
        ...Array.from(uses).map(u => `use ${u};`),
        '',
        '/**',
        cls.comments.map(c => `* ${c ?? ''}`).join('\n'),
        '*/',
        `public class ${cls.name} extends RemoteObject {`,
        `    public ${cls.name}(String id, String type, String represents, RemoteObject parent, io.puth.client.Context context) {`,
        '        super(id, type, represents, parent, context);',
        '    }',
        '',
        methodsArray.map(m => generateMethod(cls.name, m)).filter(i => !!i).join('\n\n'),
        '',
        ...NAME_TRANSLATION.java?.classes?.[cls.name]?.appendMethods ?? [],
        '}',
        '',
    ].join('\n');
    
    const dir = path.join(OUT_BASE, cls.isExternal ? 'External' : '');
    fs.mkdirSync(dir, {recursive: true});
    fs.writeFileSync(path.join(dir, `${cls.name}.java`), content, 'utf8');
    console.log(path.join(dir, `${cls.name}.java`));
}

function generateMethod(className, method, optionalIdx = null) {
    let {name, isAsync, parameters, returns, comments} = method;
    if (NAME_TRANSLATION.java?.ignore?.includes(name)) {
        return null;
    }
    if (RETURNS[className]?.[name]) {
        returns = [RETURNS[className][name]];
    } else if (!method.returnsDeclared && UNDECLARED[className]?.[name]) {
        returns = [UNDECLARED[className][name]];
    }
    
    let extra = null;
    if (optionalIdx == null) {
        console.log(parameters);
        let extraTemp = parameters.map((v, i) => generateMethod(className, method, i)).filter(i => !!i);
        if (extraTemp.length !== 0) {
            extra = extraTemp.join('\n\n') + '\n';
        }
    }
    
    console.log('-----------------------------------------------------', optionalIdx);
    
    const returnHintRaw = returns.length > 1 ? returns.join('|') : returns[0];
    
    // Determine PHP return type
    let rtn = 'Object';
    if (returns.length === 1) {
        rtn = mapType(returns[0], className);
    } else {
        const mapped = Array.from(new Set(returns.map(t => mapType(t, className))));
        if (mapped.length === 1) {
            rtn = mapped[0];
        }
    }
    
    let rest = [];
    if (optionalIdx != null) {
        if (parameters[optionalIdx].initializer == null && parameters[optionalIdx].isOptional === false) {
            console.log(optionalIdx, 'initializer null');
            return;
        }
        rest = parameters.slice(optionalIdx);
        parameters = parameters.slice(0, optionalIdx);
    }
    
    const params = parameters.map(p => `${mapType(p.type, className)} ${p.name}`).join(', ');
    let argArray = `, new Object[]{${parameters.map(p => `${p.name}`).join(', ')}}`;
    // A method that returns a value has nothing to return when the server answers undefined, where one that
    // returns its object gets the object.
    const call = rtn === 'void' || returns.every(type => type === 'this') ? 'callFunc' : 'callFuncValue';
    let callLine = `${rtn === 'void' ? '' : `return (${rtn}) `}this.${call}("${name}"${argArray});`;
    // The instance answers a list in more than one form, which callFuncArray turns into the array.
    if (rtn.endsWith('[]') && rtn !== 'byte[]') {
        callLine = `return this.callFuncArray(${rtn.slice(0, -2)}.class, "${name}"${argArray});`;
    }
    
    let nameTranslated = NAME_TRANSLATION?.java?.default?.[className]?.[name] ?? name;
    
    console.log({parameters, params});
    
    if (optionalIdx != null) {
        let args = parameters.map(p => `${p.name}`);
        rest.forEach(p => args.push(typeInitializer(p, className)));
        callLine = `${rtn === 'void' ? '' : `return `}this.${nameTranslated}(${args.join(', ')});`;
    } else {
        console.log(nameTranslated, parameters);
    }
    
    if (nameTranslated === 'createBrowserShim' && optionalIdx == null) {
        // process.exit(0);
    }
    
    return [
        extra,
        //'    /**',
        //comments.map(c => `     * ${c}`).join('\n'),
        //'     */',
        `    public ${rtn} ${nameTranslated}(${params}) {`,
        `        ${callLine}`,
        '    }',
    ].filter(i => !!i).join('\n');
}

function mapType(type, className) {
    if (!type) {
        return 'Object';
    }
    if (type === 'this') {
        return className;
    }
    if (type === 'RemoteObject') {
        return 'RemoteObject';
    }
    if (type.endsWith('[]')) {
        return `${mapType(type.replace('[]', ''))}[]`;
    }
    if (/^Array<.*>$/.test(type) || type === 'Array') {
        return 'array';
    }
    if (type === 'object') {
        return 'Map<String, Object>';
    }
    if (type === 'any') {
        return 'Object';
    }
    if (type === 'Uint8Array') {
        return 'byte[]';
    }
    
    const parts = type.split('|').map(part => part.trim());
    const given = parts.filter(part => part !== 'null');
    if (given.length === 1 && parts.length === 2 && BOXED[given[0]]) {
        return BOXED[given[0]];
    }
    
    const base = normalizeTypeName(resolveAliasName(type));
    if (isPrimitive(base)) {
        switch (base) {
            case 'string':
                return 'String';
            case 'number':
                return 'float';
            case 'boolean':
                return 'boolean';
            case 'void':
                return 'void';
            case 'int':
                return 'int';
            /*default:
                return 'Object';*/
        }
    }
    if (classes.find(c => c.name === base)) {
        return base;
    }
    return 'Object';
}

function typeInitializer(p, className) {
    if (p.isOptional) {
        return 'null';
    }
    
    if (p.initializer) {
        if (p.initializer.type === 'object') {
            return `Map.of(${p.initializer.members.map(i => {
                let value = i.type;
                if (i.type === 'string') value = `"${i.value}"`;
                else if (i.type === 'numeric') value = parseInt(i.value);
                
                return `"${i.key}", ${value}`;
            }).join(', ')})`;
        } else if (p.initializer.type === 'array') {
            // TODO support array members
            // return ` = [${p.initializer.members.map(i => {
            //     let value = i.type;
            //     if (i.type === 'string') value = `'${i.value}'`;
            //     else if (i.type === 'numeric') value = parseInt(i.value);
            //
            //     return `'${i.key}' => ${value}`;
            // }).join(', ')}]`;
            
            let type = mapType(p.type.replace('[]', ''), className);
            return `new ${type}[]{}`;
        } else if (p.initializer.type === 'null') {
            return `null`;
        }  else if (p.initializer.type === 'false') {
            return `false`;
        }  else if (p.initializer.type === 'true') {
            return `true`;
        } else if (p.initializer.value != null) {
            if (p.type === 'int') return p.initializer.value;
            else if (p.type === 'string') return `"${p.initializer.value}"`;
        }
    }
    
    return '';
}
